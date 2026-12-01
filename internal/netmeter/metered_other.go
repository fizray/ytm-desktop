//go:build !windows

package netmeter

// IsMetered is a safe non-Windows stub that reports unmetered without error.
func IsMetered() (bool, error) {
	return false, nil
}
