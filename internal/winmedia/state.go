package winmedia

// State contains display and transport state only, never stream URLs or account data.
type State struct {
	Title       string `json:"title"`
	Artist      string `json:"artist"`
	HasTrack    bool   `json:"hasTrack"`
	Playing     bool   `json:"playing"`
	CanNext     bool   `json:"canNext"`
	CanPrevious bool   `json:"canPrevious"`
}

type Status struct {
	Ready bool   `json:"ready"`
	Error string `json:"error,omitempty"`
}
