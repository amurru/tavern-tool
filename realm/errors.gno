package bench

import "errors"

var (
	ErrSpoofedRealm    = errors.New("bench: realm handle is not current")
	ErrNotUserCall     = errors.New("bench: caller must be a direct user call")
	ErrInvalidTitle    = errors.New("bench: invalid title")
	ErrInvalidHash     = errors.New("bench: hash must be 64 lowercase hex characters")
	ErrInvalidSkills   = errors.New("bench: skills field too long")
	ErrInvalidBudget   = errors.New("bench: budget out of range")
	ErrInvalidAmount   = errors.New("bench: amount out of range")
	ErrInvalidWindow   = errors.New("bench: window out of range")
	ErrInvalidArbiter  = errors.New("bench: invalid arbiter")
	ErrInvalidPayment  = errors.New("bench: attached coins do not match the required amount")
	ErrHeightOverflow  = errors.New("bench: height overflow")
	ErrJobNotFound     = errors.New("bench: job not found")
	ErrBidNotFound     = errors.New("bench: bid not found")
	ErrJobNotOpen      = errors.New("bench: job is not open")
	ErrBidNotActive    = errors.New("bench: bid is not active")
	ErrBidDeadlinePast = errors.New("bench: bid deadline has passed")
	ErrUnauthorized    = errors.New("bench: caller is not authorized")
	ErrSelfBid         = errors.New("bench: client cannot bid on own job")
	ErrDuplicateBid    = errors.New("bench: caller already has an active bid on this job")
	ErrForeignBid      = errors.New("bench: bid does not belong to this job")
	ErrArbiterConflict = errors.New("bench: arbiter conflicts with the winning freelancer")
	ErrInsufficient    = errors.New("bench: realm balance is insufficient")
)
