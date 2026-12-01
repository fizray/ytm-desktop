package scrobble

type ListeningState struct {
	Credential      string
	Revision        uint64
	EnabledRevision uint64
	Active          bool
}

// ListeningClock credits only intervals whose two reports share an active policy.
type ListeningClock struct {
	state   ListeningState
	Seconds float64
}

func NewListeningClock(state ListeningState) ListeningClock { return ListeningClock{state: state} }

func (c *ListeningClock) Add(delta float64, next ListeningState) {
	if c.state.Credential != next.Credential {
		c.Seconds = 0
	}
	if next.Active && c.state == next && delta > 0 {
		c.Seconds += delta
	}
	c.state = next
}
