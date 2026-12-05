package nativeaudio

import (
	"errors"
	"io"
	"sync"
)

const (
	pcmFrameBytes       = 4
	defaultSampleRate   = 48000
	defaultRingCapacity = defaultSampleRate * pcmFrameBytes * 2 // 2.0s of 48 kHz stereo PCM16
	readerChunkBytes    = 16384                                 // 4096 frames per read
)

// pcmRingBuffer decouples blocking io.Reader / FFmpeg pipe reads from the
// real-time WASAPI audio callback thread. All byte counts stored in the ring
// are exact multiples of pcmFrameBytes.
type pcmRingBuffer struct {
	mu        sync.Mutex
	buf       []byte
	r, w      int
	count     int
	eof       bool
	readErr   error
	closed    bool
	spaceCond *sync.Cond
	onData    func()
}

func newPCMRingBuffer(capacity int, onData func()) *pcmRingBuffer {
	if capacity < readerChunkBytes {
		capacity = readerChunkBytes
	}
	capacity -= capacity % pcmFrameBytes
	rb := &pcmRingBuffer{
		buf:    make([]byte, capacity),
		onData: onData,
	}
	rb.spaceCond = sync.NewCond(&rb.mu)
	return rb
}

// Write pushes frame-aligned PCM bytes into the ring, blocking while full until
// space opens or the ring is closed.
func (rb *pcmRingBuffer) Write(p []byte) error {
	for len(p) > 0 {
		rb.mu.Lock()
		for rb.count == len(rb.buf) && !rb.closed {
			rb.spaceCond.Wait()
		}
		if rb.closed {
			rb.mu.Unlock()
			return io.ErrClosedPipe
		}
		free := len(rb.buf) - rb.count
		n := len(p)
		if n > free {
			n = free
		}
		// Keep ring writes frame-aligned so readers never see a split frame.
		n -= n % pcmFrameBytes
		if n == 0 {
			rb.mu.Unlock()
			continue
		}
		first := len(rb.buf) - rb.w
		if first > n {
			first = n
		}
		copy(rb.buf[rb.w:rb.w+first], p[:first])
		if n > first {
			copy(rb.buf[:n-first], p[first:n])
		}
		rb.w = (rb.w + n) % len(rb.buf)
		rb.count += n
		notify := rb.onData
		rb.mu.Unlock()
		if notify != nil {
			notify()
		}
		p = p[n:]
	}
	return nil
}

// Finish records EOF or a fatal input read error and notifies any waiting consumer.
func (rb *pcmRingBuffer) Finish(err error) {
	rb.mu.Lock()
	rb.eof = true
	if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
		rb.readErr = err
	}
	notify := rb.onData
	rb.mu.Unlock()
	if notify != nil {
		notify()
	}
}

// Close aborts the ring buffer and wakes any blocked writer immediately.
func (rb *pcmRingBuffer) Close() {
	rb.mu.Lock()
	if !rb.closed {
		rb.closed = true
		rb.spaceCond.Broadcast()
	}
	notify := rb.onData
	rb.mu.Unlock()
	if notify != nil {
		notify()
	}
}

// Ready reports whether at least minBytes are buffered, or the input reached EOF/error.
func (rb *pcmRingBuffer) Ready(minBytes int) (ready bool, eof bool, err error) {
	rb.mu.Lock()
	defer rb.mu.Unlock()
	if rb.closed {
		return true, true, io.ErrClosedPipe
	}
	if rb.count >= minBytes {
		return true, rb.eof, nil
	}
	if rb.eof {
		return true, true, rb.readErr
	}
	return false, false, nil
}

// ReadPacket copies up to len(dst) frame-aligned bytes without blocking.
// done is true only after EOF has been reached and all buffered bytes have been drained.
func (rb *pcmRingBuffer) ReadPacket(dst []byte) (n int, done bool, err error) {
	want := len(dst) - (len(dst) % pcmFrameBytes)
	rb.mu.Lock()
	if rb.count > 0 && want > 0 {
		n = rb.count
		if n > want {
			n = want
		}
		first := len(rb.buf) - rb.r
		if first > n {
			first = n
		}
		copy(dst[:first], rb.buf[rb.r:rb.r+first])
		if n > first {
			copy(dst[first:n], rb.buf[:n-first])
		}
		rb.r = (rb.r + n) % len(rb.buf)
		rb.count -= n
		rb.spaceCond.Signal()
	}
	if rb.count == 0 && rb.eof {
		done = true
		err = rb.readErr
	}
	rb.mu.Unlock()
	return n, done, err
}

// startPump starts a background goroutine that copies PCM16 stereo bytes from r
// into rb in large chunks, preserving frame alignment across arbitrary Read sizes.
func (rb *pcmRingBuffer) startPump(r io.Reader) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		buf := make([]byte, readerChunkBytes+pcmFrameBytes)
		carry := 0
		for {
			n, err := r.Read(buf[carry : carry+readerChunkBytes])
			total := carry + n
			aligned := total - (total % pcmFrameBytes)
			if aligned > 0 {
				if writeErr := rb.Write(buf[:aligned]); writeErr != nil {
					return
				}
			}
			rem := total - aligned
			if rem > 0 {
				copy(buf[:rem], buf[aligned:total])
			}
			carry = rem
			if err != nil {
				if (err == io.EOF || err == io.ErrUnexpectedEOF) && carry != 0 {
					rb.Finish(errors.New("PCM input ended mid-frame"))
					return
				}
				rb.Finish(err)
				return
			}
		}
	}()
	return done
}
