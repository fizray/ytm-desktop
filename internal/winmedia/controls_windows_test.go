package winmedia

import "testing"

// A wrong parameterized delegate IID builds but prevents Windows event registration.
func TestTypedDelegateMatchesWindowsMetadata(t *testing.T) {
	got := typedIID("Windows.Media.SystemMediaTransportControls", "99fa3ff4-1742-42a6-902e-087d41f965ec", "Windows.Media.SystemMediaTransportControlsButtonPressedEventArgs", "b7f47116-a56f-4dc8-9e11-92031f4a87c2")
	if got != delegateIID {
		t.Fatalf("delegate IID %s != metadata %s", got.String(), delegateIID.String())
	}
}
