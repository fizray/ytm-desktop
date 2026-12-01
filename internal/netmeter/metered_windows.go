//go:build windows

package netmeter

import (
	"fmt"
	"runtime"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	coInitMultithreaded = 0x0
	clsctxAll           = 0x17
	sOK                 = 0x00000000
	sFalse              = 0x00000001
	rpcEChangedMode     = -2147417850 // 0x80010106
)

var (
	modOle32             = windows.NewLazySystemDLL("ole32.dll")
	procCoInitializeEx   = modOle32.NewProc("CoInitializeEx")
	procCoUninitialize   = modOle32.NewProc("CoUninitialize")
	procCoCreateInstance = modOle32.NewProc("CoCreateInstance")

	// CLSID_NetworkListManager {DCB00C01-570F-4A9B-8D69-199FDBA5723B}
	clsidNetworkListManager = windows.GUID{
		Data1: 0xDCB00C01,
		Data2: 0x570F,
		Data3: 0x4A9B,
		Data4: [8]byte{0x8D, 0x69, 0x19, 0x9F, 0xDB, 0xA5, 0x72, 0x3B},
	}

	// IID_INetworkCostManager {DCB00008-570F-4A9B-8D69-199FDBA5723B}
	iidINetworkCostManager = windows.GUID{
		Data1: 0xDCB00008,
		Data2: 0x570F,
		Data3: 0x4A9B,
		Data4: [8]byte{0x8D, 0x69, 0x19, 0x9F, 0xDB, 0xA5, 0x72, 0x3B},
	}
)

type iNetworkCostManager struct {
	vtbl *iNetworkCostManagerVtbl
}

// INetworkCostManager inherits directly from IUnknown (netlistmgr.h).
type iNetworkCostManagerVtbl struct {
	queryInterface    uintptr
	addRef            uintptr
	release           uintptr
	getCost           uintptr
	getDataPlanStatus uintptr
}

// IsMetered queries the Windows Network List Manager (INetworkCostManager::GetCost)
// for the machine-wide internet connection cost and returns true when the link
// is fixed, variable, roaming, or approaching/over its data limit.
func IsMetered() (bool, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	r0, _, _ := procCoInitializeEx.Call(0, coInitMultithreaded)
	hr := int32(r0)
	needUninit := false
	switch hr {
	case sOK, sFalse:
		needUninit = true
	case rpcEChangedMode:
		// Thread already initialized COM in another apartment (e.g. STA);
		// NetworkListManager works across apartments without re-initializing.
	default:
		if hr < 0 {
			return false, fmt.Errorf("CoInitializeEx failed: HRESULT 0x%08X", uint32(hr))
		}
	}
	if needUninit {
		defer procCoUninitialize.Call()
	}

	var mgr *iNetworkCostManager
	r0, _, _ = procCoCreateInstance.Call(
		uintptr(unsafe.Pointer(&clsidNetworkListManager)),
		0,
		clsctxAll,
		uintptr(unsafe.Pointer(&iidINetworkCostManager)),
		uintptr(unsafe.Pointer(&mgr)),
	)
	if hr = int32(r0); hr < 0 || mgr == nil {
		return false, fmt.Errorf("CoCreateInstance(NetworkListManager) failed: HRESULT 0x%08X", uint32(hr))
	}
	defer syscall.SyscallN(mgr.vtbl.release, uintptr(unsafe.Pointer(mgr)))

	var cost uint32
	r0, _, _ = syscall.SyscallN(
		mgr.vtbl.getCost,
		uintptr(unsafe.Pointer(mgr)),
		uintptr(unsafe.Pointer(&cost)),
		0, // NULL pDestIPAddr => machine-wide internet connection cost
	)
	if hr = int32(r0); hr < 0 {
		return false, fmt.Errorf("INetworkCostManager::GetCost failed: HRESULT 0x%08X", uint32(hr))
	}
	return IsMeteredCost(cost), nil
}
