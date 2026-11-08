package app

import "errors"

type Features struct {
	Version          int      `json:"version"`
	HiddenShelves    []string `json:"hiddenShelves"`
	HideVideos       bool     `json:"hideVideos"`
	MusicOnly        bool     `json:"musicOnly"`
	Theme            string   `json:"theme"`
	Font             string   `json:"font"`
	ReduceMotion     bool     `json:"reduceMotion"`
	PlayerMode       string   `json:"playerMode"`
	Language         string   `json:"language"`
	CrossfadeSeconds int      `json:"crossfadeSeconds"`
}

func DefaultFeatures() Features {
	return Features{Version: 1, HiddenShelves: []string{}, Theme: "system", Font: "system", PlayerMode: "full", Language: "id"}
}
func (f Features) Validate() error {
	if f.Version != 1 || len(f.HiddenShelves) > 100 || f.Theme != "system" && f.Theme != "light" && f.Theme != "dark" || f.Font != "system" && f.Font != "sans" && f.Font != "serif" || f.PlayerMode != "full" && f.PlayerMode != "compact" || len(f.Language) > 16 || f.CrossfadeSeconds < 0 || f.CrossfadeSeconds > 12 {
		return errors.New("invalid preferences")
	}
	for _, s := range f.HiddenShelves {
		if len(s) == 0 || len(s) > 120 {
			return errors.New("invalid shelf id")
		}
	}
	return nil
}
