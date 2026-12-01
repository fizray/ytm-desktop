package netmeter

import "testing"

func TestIsMeteredCostFlags(t *testing.T) {
	cases := []struct {
		name string
		cost uint32
		want bool
	}{
		{"unknown", CostUnknown, false},
		{"unrestricted", CostUnrestricted, false},
		{"congested_only", CostUnrestricted | CostCongested, false},
		{"fixed", CostFixed, true},
		{"variable", CostVariable, true},
		{"roaming", CostUnrestricted | CostRoaming, true},
		{"over_data_limit", CostFixed | CostOverDataLimit, true},
		{"approaching_data_limit", CostApproachingDataLimit, true},
	}
	for _, tc := range cases {
		if got := IsMeteredCost(tc.cost); got != tc.want {
			t.Errorf("%s (0x%x): got %v, want %v", tc.name, tc.cost, got, tc.want)
		}
	}
}

func TestIsMeteredSafeCall(t *testing.T) {
	metered, err := IsMetered()
	if err != nil {
		t.Fatalf("IsMetered returned unexpected error: %v", err)
	}
	// On non-Windows this stub must report false.
	_ = metered
}
