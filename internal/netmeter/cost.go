package netmeter

// NLM_CONNECTION_COST values from Windows SDK netlistmgr.h.
const (
	CostUnknown              uint32 = 0x0
	CostUnrestricted         uint32 = 0x1
	CostFixed                uint32 = 0x2
	CostVariable             uint32 = 0x4
	CostOverDataLimit        uint32 = 0x10000
	CostCongested            uint32 = 0x20000
	CostRoaming              uint32 = 0x40000
	CostApproachingDataLimit uint32 = 0x80000
)

// IsMeteredCost interprets an NLM_CONNECTION_COST bitmask and reports whether
// the network connection should be treated as metered.
func IsMeteredCost(cost uint32) bool {
	const meteredMask = CostFixed | CostVariable | CostRoaming | CostOverDataLimit | CostApproachingDataLimit
	return cost&meteredMask != 0
}
