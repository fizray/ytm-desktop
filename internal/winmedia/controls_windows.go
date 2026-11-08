package winmedia

// Native WinRT SMTC interop. ABI slots follow Microsoft's Windows.Media metadata:
// https://github.com/microsoft/windows-rs/blob/master/crates/libs/windows/src/Windows/Media/mod.rs
// Session ownership follows JustAnotherMusicClient (Apache-2.0): keep a native MediaPlayer
// alive solely for SMTC and dispatch transport actions to the existing frontend player.
import (
	"context"
	"crypto/sha1"
	"fmt"
	"runtime"
	"sync"
	"sync/atomic"
	"syscall"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

var combase = windows.NewLazySystemDLL("combase.dll")
var roInit = combase.NewProc("RoInitialize")
var roUninit = combase.NewProc("RoUninitialize")
var createString = combase.NewProc("WindowsCreateString")
var deleteString = combase.NewProc("WindowsDeleteString")
var activateInstance = combase.NewProc("RoActivateInstance")

type comObject struct{ table *[36]uintptr }

func invoke(obj *comObject, slot int, args ...uintptr) error {
	values := append([]uintptr{uintptr(unsafe.Pointer(obj))}, args...)
	hr, _, _ := syscall.SyscallN(obj.table[slot], values...)
	if int32(hr) < 0 {
		return fmt.Errorf("SMTC call %d: HRESULT 0x%08X", slot, uint32(hr))
	}
	return nil
}
func release(obj *comObject) {
	if obj != nil {
		_ = invoke(obj, 2)
	}
}
func guid(s string) windows.GUID {
	g, err := windows.GUIDFromString(s)
	if err != nil {
		panic(err)
	}
	return g
}
func hstring(s string) (uintptr, error) {
	text := utf16.Encode([]rune(s))
	var h uintptr
	var p *uint16
	if len(text) > 0 {
		p = &text[0]
	}
	hr, _, _ := createString.Call(uintptr(unsafe.Pointer(p)), uintptr(len(text)), uintptr(unsafe.Pointer(&h)))
	runtime.KeepAlive(text)
	if int32(hr) < 0 {
		return 0, fmt.Errorf("WindowsCreateString: 0x%08X", uint32(hr))
	}
	return h, nil
}
func setText(obj *comObject, slot int, text string) error {
	h, err := hstring(text)
	if err != nil {
		return err
	}
	defer deleteString.Call(h)
	return invoke(obj, slot, h)
}

type buttonHandler struct {
	table   *[4]uintptr
	refs    atomic.Int32
	closed  atomic.Bool
	command func(string)
	iid     windows.GUID
	action  string
}

var unknownIID = guid("{00000000-0000-0000-C000-000000000046}")
var agileIID = guid("{94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90}")
var delegateIID = guid("{0557e996-7b23-5bae-aa81-ea0d671143a4}") // WinRT TypedEventHandler<SMTC,ButtonPressedEventArgs>
var handlerTable = [4]uintptr{
	syscall.NewCallback(func(self *buttonHandler, iid *windows.GUID, out **buttonHandler) uintptr {
		if out == nil || iid == nil {
			return 0x80004003
		}
		*out = nil
		if *iid != unknownIID && *iid != agileIID && *iid != self.iid {
			return 0x80004002
		}
		*out = self
		self.refs.Add(1)
		return 0
	}),
	syscall.NewCallback(func(self *buttonHandler) uintptr { return uintptr(self.refs.Add(1)) }),
	syscall.NewCallback(func(self *buttonHandler) uintptr { return uintptr(self.refs.Add(-1)) }),
	syscall.NewCallback(func(self *buttonHandler, sender, args *comObject) uintptr {
		if self.closed.Load() {
			return 0
		}
		if self.action != "" {
			if err := invoke(args, 7, 1); err != nil {
				return 0x80004005
			} // Handled=true, do not operate owner-only player.
			self.command(self.action)
			return 0
		}
		var button int32
		if err := invoke(args, 6, uintptr(unsafe.Pointer(&button))); err != nil {
			return 0x80004005
		}
		action := map[int32]string{2: "stop"}[button] // Other buttons use CommandManager, avoiding duplicate actions.
		if action != "" {
			self.command(action)
		}
		return 0
	}),
}

type Bridge struct {
	once            sync.Once
	updates         chan State
	mu              sync.RWMutex
	status          Status
	handler         *buttonHandler // Root COM delegate for the lifetime of the app.
	commandHandlers []*buttonHandler
}

func New() *Bridge               { return &Bridge{updates: make(chan State, 1)} }
func (b *Bridge) Status() Status { b.mu.RLock(); defer b.mu.RUnlock(); return b.status }
func (b *Bridge) Update(s State) {
	select {
	case b.updates <- s:
	default:
		select {
		case <-b.updates:
		default:
		}
		select {
		case b.updates <- s:
		default:
		}
	}
}
func (b *Bridge) Attach(ctx context.Context, command func(string)) {
	b.once.Do(func() {
		commands := make(chan string, 64)
		go func() {
			for {
				select {
				case <-ctx.Done():
					return
				case action := <-commands:
					command(action)
				}
			}
		}()
		go func() {
			// COM callbacks return before the UI dispatch, avoiding cross-thread UI waits.
			err := b.run(ctx, func(action string) {
				select {
				case commands <- action:
				case <-ctx.Done():
				}
			})
			b.mu.Lock()
			defer b.mu.Unlock()
			b.status.Ready = false
			if err != nil {
				b.status.Error = err.Error()
			}
		}()
	})
}
func (b *Bridge) run(ctx context.Context, command func(string)) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hr, _, _ := roInit.Call(1)
	if int32(hr) < 0 {
		return fmt.Errorf("RoInitialize: 0x%08X", uint32(hr))
	}
	defer roUninit.Call()
	name, err := hstring("Windows.Media.Playback.MediaPlayer")
	if err != nil {
		return err
	}
	defer deleteString.Call(name)
	var player *comObject
	hr, _, _ = activateInstance.Call(name, uintptr(unsafe.Pointer(&player)))
	if int32(hr) < 0 {
		return fmt.Errorf("RoActivateInstance MediaPlayer: 0x%08X", uint32(hr))
	}
	defer release(player)
	defer closePlayer(player)
	var player2, player3, manager *comObject
	iid2 := guid("{3c841218-2123-4fc5-9082-2f883f77bdf5}")
	if err = invoke(player, 0, uintptr(unsafe.Pointer(&iid2)), uintptr(unsafe.Pointer(&player2))); err != nil {
		return err
	}
	defer release(player2)
	iid3 := guid("{ee0660da-031b-4feb-bd9b-92e0a0a8d299}")
	if err = invoke(player, 0, uintptr(unsafe.Pointer(&iid3)), uintptr(unsafe.Pointer(&player3))); err != nil {
		return err
	}
	defer release(player3)
	if err = invoke(player3, 17, uintptr(unsafe.Pointer(&manager))); err != nil {
		return err
	}
	defer release(manager)
	// Adapted from JustAnotherMusicClient: explicitly enabled command behaviors,
	// with Handled=true callbacks routing to frontend rather than this owner-only player.
	if err = invoke(manager, 7, 1); err != nil {
		return err
	}
	for _, spec := range []struct {
		slot              int
		behavior          int
		action, name, iid string
	}{
		{19, 9, "play", "Play", "9af0004e-578b-4c56-a006-16159d888a48"},
		{21, 10, "pause", "Pause", "5ceccd1c-c25c-4221-b16c-c3c98ce012d6"},
		{23, 11, "nexttrack", "Next", "e1504433-a2b0-45d4-b9de-5f42ac14a839"},
		{25, 12, "previoustrack", "Previous", "525e3081-4632-4f76-99b1-d771623f6287"},
	} {
		var behavior *comObject
		if err = invoke(manager, spec.behavior, uintptr(unsafe.Pointer(&behavior))); err != nil {
			return err
		}
		err = invoke(behavior, 9, 1)
		release(behavior)
		if err != nil {
			return err
		} // EnablingRule.Always
		h := &buttonHandler{table: &handlerTable, command: command, action: spec.action,
			iid: typedIID("Windows.Media.Playback.MediaPlaybackCommandManager", "5acee5a6-5cb6-4a5a-8521-cc86b1c1ed37", "Windows.Media.Playback.MediaPlaybackCommandManager"+spec.name+"ReceivedEventArgs", spec.iid)}
		h.refs.Store(1)
		b.commandHandlers = append(b.commandHandlers, h)
		var token int64
		if err = invoke(manager, spec.slot, uintptr(unsafe.Pointer(h)), uintptr(unsafe.Pointer(&token))); err != nil {
			return err
		}
		defer func(slot int, token int64, h *buttonHandler) {
			h.closed.Store(true)
			_ = invoke(manager, slot+1, uintptr(token))
			runtime.KeepAlive(h)
		}(spec.slot, token, h)
	}
	var controls *comObject
	if err = invoke(player2, 6, uintptr(unsafe.Pointer(&controls))); err != nil {
		return err
	}
	defer release(controls)
	var display, music *comObject
	if err = invoke(controls, 8, uintptr(unsafe.Pointer(&display))); err != nil {
		return err
	}
	defer release(display)
	if err = invoke(display, 7, 1); err != nil {
		return err
	} // MediaPlaybackType.Music
	if err = invoke(display, 12, uintptr(unsafe.Pointer(&music))); err != nil {
		return err
	}
	defer release(music)
	d := &buttonHandler{table: &handlerTable, command: command, iid: delegateIID}
	d.refs.Store(1)
	b.handler = d
	var token int64
	if err = invoke(controls, 32, uintptr(unsafe.Pointer(d)), uintptr(unsafe.Pointer(&token))); err != nil {
		return err
	}
	defer func() {
		d.closed.Store(true)
		_ = invoke(controls, 33, uintptr(token))
		_ = invoke(controls, 11, 0)
		runtime.KeepAlive(d)
	}()
	b.mu.Lock()
	b.status = Status{Ready: true}
	b.mu.Unlock()
	for {
		select {
		case <-ctx.Done():
			return nil
		case s := <-b.updates:
			if err = b.apply(controls, display, music, s); err != nil {
				return err
			}
		}
	}
}
func flag(v bool) uintptr {
	if v {
		return 1
	}
	return 0
}
func (b *Bridge) apply(controls, display, music *comObject, s State) error {
	for _, setting := range []struct {
		slot  int
		value bool
	}{{11, s.HasTrack}, {13, s.HasTrack}, {15, s.HasTrack}, {17, s.HasTrack}, {25, s.HasTrack && s.CanPrevious}, {27, s.HasTrack && s.CanNext}} {
		if err := invoke(controls, setting.slot, flag(setting.value)); err != nil {
			return err
		}
	}
	if err := setText(music, 7, s.Title); err != nil {
		return err
	}
	if err := setText(music, 11, s.Artist); err != nil {
		return err
	}
	if err := invoke(display, 17); err != nil {
		return err
	}
	status := uintptr(4) // Paused keeps the app session enabled after Stop and during loading.
	if !s.HasTrack {
		status = 0
	} else if s.Playing {
		status = 3
	}
	return invoke(controls, 7, status)
}

func closePlayer(player *comObject) {
	var closable *comObject
	iid := guid("{30d5a829-7fa4-4026-83bb-d75bae4ea99e}")
	if invoke(player, 0, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&closable))) == nil {
		_ = invoke(closable, 6)
		release(closable)
	}
}

func typedIID(sender, senderIID, args, argsIID string) windows.GUID {
	namespace := []byte{0x11, 0xf4, 0x7a, 0xd5, 0x7b, 0x73, 0x42, 0xc0, 0xab, 0xae, 0x87, 0x8b, 0x1e, 0x16, 0xad, 0xee}
	sig := fmt.Sprintf("pinterface({9de1c534-6ae1-11e0-84e1-18a905bcc53f};rc(%s;{%s});rc(%s;{%s}))", sender, senderIID, args, argsIID)
	h := sha1.Sum(append(namespace, []byte(sig)...))
	h[6] = (h[6] & 15) | 0x50
	h[8] = (h[8] & 63) | 0x80
	return guid(fmt.Sprintf("{%x-%x-%x-%x-%x}", h[:4], h[4:6], h[6:8], h[8:10], h[10:16]))
}
