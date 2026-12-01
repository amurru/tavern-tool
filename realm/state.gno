package bench

import (
	"chain/runtime"
)

const (
	// UgnotDenom is the only coin denomination this slice handles.
	UgnotDenom = "ugnot"
	// MinBond is 1 GNOT in ugnot. The bond is max(amount/10, MinBond).
	MinBond int64 = 1000000
	// MaxBudget caps a single job budget at 1e15 ugnot.
	MaxBudget int64 = 1000000000000000
	// MaxWindowBlocks caps any bidding, delivery or review window.
	MaxWindowBlocks int64 = 100000
	// MaxTitleLen is the byte length bound for a job title.
	MaxTitleLen = 128
	// MaxSkillsLen is the byte length bound for the skills field.
	MaxSkillsLen = 256
	// MaxPageSize is the hard cap for every paginated view.
	MaxPageSize = 100
	// maxInt64 is used for explicit height overflow checks.
	maxInt64 int64 = 9223372036854775807
)

var (
	jobs        map[int]*Job
	bids        map[int]*Bid
	bidsByJob   map[int][]int
	workRecords map[int]*WorkRecord
	jobIDs      []int
	nextJobID   int
	nextBidID   int
)

// ensureInit lazily creates the storage roots. Gno persists these roots across
// transactions, so later calls see the existing maps.
func ensureInit() {
	if jobs == nil {
		jobs = make(map[int]*Job)
	}
	if bids == nil {
		bids = make(map[int]*Bid)
	}
	if bidsByJob == nil {
		bidsByJob = make(map[int][]int)
	}
	if workRecords == nil {
		workRecords = make(map[int]*WorkRecord)
	}
}

// isLowerHex64 reports whether s is exactly 64 lowercase hexadecimal chars.
func isLowerHex64(s string) bool {
	if len(s) != 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= '0' && c <= '9' {
			continue
		}
		if c >= 'a' && c <= 'f' {
			continue
		}
		return false
	}
	return true
}

// isValidWindow reports whether a window is positive and bounded.
func isValidWindow(w int64) bool {
	return w > 0 && w <= MaxWindowBlocks
}

// addHeight adds a bounded window to a height and panics on overflow.
func addHeight(h, w int64) int64 {
	if h > maxInt64-w {
		panic(ErrHeightOverflow)
	}
	return h + w
}

// bondFor returns the fixed commitment bond for a bid amount.
func bondFor(amount int64) int64 {
	b := amount / 10
	if b < MinBond {
		return MinBond
	}
	return b
}

// clampLimit clamps a view page size into 1..MaxPageSize.
func clampLimit(limit int) int {
	if limit < 1 {
		return 1
	}
	if limit > MaxPageSize {
		return MaxPageSize
	}
	return limit
}

// jobStateName renders a JobState as a stable lowercase string for JSON views.
func jobStateName(s JobState) string {
	switch s {
	case JobOpen:
		return "open"
	case JobAssigned:
		return "assigned"
	case JobSubmitted:
		return "submitted"
	case JobCompleted:
		return "completed"
	case JobDisputed:
		return "disputed"
	case JobCancelled:
		return "cancelled"
	case JobAbandoned:
		return "abandoned"
	default:
		return "unknown"
	}
}

// bidStateName renders a BidState as a stable lowercase string for JSON views.
func bidStateName(s BidState) string {
	switch s {
	case BidActive:
		return "active"
	case BidAccepted:
		return "accepted"
	case BidRejected:
		return "rejected"
	case BidWithdrawn:
		return "withdrawn"
	default:
		return "unknown"
	}
}

// chainHeight returns the current block height.
func chainHeight() int64 {
	return runtime.ChainHeight()
}
