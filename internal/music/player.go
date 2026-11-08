package music

import youtube "github.com/kkdai/youtube/v2"

const mediaUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"

type anonymousPlayerKey struct{}

// Configure the SDK once, before any client can be created. The SDK exposes
// DefaultClient for this purpose; changing it during playback would race.
// Unlike Android sdkless, these direct URLs passed actual first/tail probes.
func init() {
	youtube.DefaultClient = youtube.ClientInfo{
		Name: "VISIONOS", Version: "1.02", DeviceModel: "RealityDevice17,1", UserAgent: mediaUserAgent,
	}
}
