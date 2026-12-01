package bench

import "strconv"

const hexDigits = "0123456789abcdef"

// jsonQuote quotes and escapes a string for JSON output. It keeps output
// bounded and valid for arbitrary user-provided title and skills text.
func jsonQuote(s string) string {
	out := "\""
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch c {
		case '"':
			out += "\\\""
		case '\\':
			out += "\\\\"
		case '\n':
			out += "\\n"
		case '\r':
			out += "\\r"
		case '\t':
			out += "\\t"
		default:
			if c < 0x20 {
				out += "\\u00"
				hi := int(c >> 4)
				lo := int(c & 0x0f)
				out += hexDigits[hi : hi+1]
				out += hexDigits[lo : lo+1]
			} else {
				out += s[i : i+1]
			}
		}
	}
	return out + "\""
}

// joinStrings joins parts with sep without importing strings.
func joinStrings(parts []string, sep string) string {
	out := ""
	for i := 0; i < len(parts); i++ {
		if i > 0 {
			out += sep
		}
		out += parts[i]
	}
	return out
}

// jobJSONObject renders one job as a JSON object.
func jobJSONObject(job *Job) string {
	return "{" +
		"\"id\":" + strconv.Itoa(job.ID) +
		",\"client\":" + jsonQuote(job.Client.String()) +
		",\"title\":" + jsonQuote(job.Title) +
		",\"descriptionHash\":" + jsonQuote(job.DescriptionHash) +
		",\"skills\":" + jsonQuote(job.Skills) +
		",\"budget\":" + strconv.FormatInt(job.Budget, 10) +
		",\"escrow\":" + strconv.FormatInt(job.Escrow, 10) +
		",\"bidDeadlineHeight\":" + strconv.FormatInt(job.BidDeadlineHeight, 10) +
		",\"deliveryDeadline\":" + strconv.FormatInt(job.DeliveryDeadline, 10) +
		",\"deliveryWindowBlocks\":" + strconv.FormatInt(job.DeliveryWindowBlocks, 10) +
		",\"reviewWindowBlocks\":" + strconv.FormatInt(job.ReviewWindowBlocks, 10) +
		",\"submittedHeight\":" + strconv.FormatInt(job.SubmittedHeight, 10) +
		",\"reviewDeadline\":" + strconv.FormatInt(reviewDeadline(job), 10) +
		",\"deliverableHash\":" + jsonQuote(job.DeliverableHash) +
		",\"arbiter\":" + jsonQuote(job.Arbiter.String()) +
		",\"state\":" + jsonQuote(jobStateName(job.State)) +
		",\"acceptedBidID\":" + strconv.Itoa(job.AcceptedBidID) +
		",\"createdHeight\":" + strconv.FormatInt(job.CreatedHeight, 10) +
		",\"disputeDeadline\":" + strconv.FormatInt(job.DisputeDeadline, 10) +
		",\"disputeReasonHash\":" + jsonQuote(job.DisputeReasonHash) +
		"}"
}

// bidJSONObject renders one bid as a JSON object.
func bidJSONObject(bid *Bid) string {
	return "{" +
		"\"id\":" + strconv.Itoa(bid.ID) +
		",\"jobID\":" + strconv.Itoa(bid.JobID) +
		",\"freelancer\":" + jsonQuote(bid.Freelancer.String()) +
		",\"amount\":" + strconv.FormatInt(bid.Amount, 10) +
		",\"bond\":" + strconv.FormatInt(bid.Bond, 10) +
		",\"planHash\":" + jsonQuote(bid.PlanHash) +
		",\"state\":" + jsonQuote(bidStateName(bid.State)) +
		",\"createdHeight\":" + strconv.FormatInt(bid.CreatedHeight, 10) +
		"}"
}

// JobJSON returns one job as JSON, or a bounded error object when it does not
// exist.
func JobJSON(id int) string {
	job := jobs[id]
	if job == nil {
		return "{\"error\":\"job not found\"}"
	}
	return jobJSONObject(job)
}

// JobsJSON returns a newest-first page of jobs as JSON. limit is clamped to
// 1..MaxPageSize. A negative or out-of-range offset yields an empty page.
func JobsJSON(offset, limit int) string {
	limit = clampLimit(limit)
	total := len(jobIDs)

	capHint := limit
	if total < capHint {
		capHint = total
	}
	items := make([]string, 0, capHint)
	if offset >= 0 && offset < total {
		for i := total - 1 - offset; i >= 0 && len(items) < limit; i-- {
			job := jobs[jobIDs[i]]
			if job != nil {
				items = append(items, jobJSONObject(job))
			}
		}
	}

	return "{" +
		"\"jobs\":[" + joinStrings(items, ",") + "]" +
		",\"offset\":" + strconv.Itoa(offset) +
		",\"limit\":" + strconv.Itoa(limit) +
		",\"total\":" + strconv.Itoa(total) +
		"}"
}

// BidsJSON returns a page of bids for one job in creation order. limit is
// clamped to 1..MaxPageSize. A negative or out-of-range offset yields an empty
// page.
func BidsJSON(jobID, offset, limit int) string {
	limit = clampLimit(limit)
	ids := bidsByJob[jobID]
	total := len(ids)

	capHint := limit
	if total < capHint {
		capHint = total
	}
	items := make([]string, 0, capHint)
	if offset >= 0 && offset < total {
		for i := offset; i < total && len(items) < limit; i++ {
			bid := bids[ids[i]]
			if bid != nil {
				items = append(items, bidJSONObject(bid))
			}
		}
	}

	return "{" +
		"\"jobID\":" + strconv.Itoa(jobID) +
		",\"bids\":[" + joinStrings(items, ",") + "]" +
		",\"offset\":" + strconv.Itoa(offset) +
		",\"limit\":" + strconv.Itoa(limit) +
		",\"total\":" + strconv.Itoa(total) +
		"}"
}

// unimplementedView is the versioned placeholder returned by later-slice
// views. It deliberately serves no fake data.
func unimplementedView() string {
	return "{\"status\":\"unimplemented\",\"step\":\"realm-slice-1\"}"
}

// workJSONObject renders one work record for a viewer address. The role says
// how the viewer participated in that job.
func workJSONObject(rec *WorkRecord, viewer address) string {
	role := "client"
	if rec.Freelancer == viewer {
		role = "freelancer"
	}
	return "{" +
		"\"jobID\":" + strconv.Itoa(rec.JobID) +
		",\"client\":" + jsonQuote(rec.Client.String()) +
		",\"freelancer\":" + jsonQuote(rec.Freelancer.String()) +
		",\"amount\":" + strconv.FormatInt(rec.Amount, 10) +
		",\"deliverableHash\":" + jsonQuote(rec.DeliverableHash) +
		",\"completedHeight\":" + strconv.FormatInt(rec.CompletedHeight, 10) +
		",\"outcome\":" + jsonQuote(rec.Outcome) +
		",\"late\":" + boolString(rec.Late) +
		",\"role\":" + jsonQuote(role) +
		"}"
}

// ProfileJSON returns a newest-first page of work records where addr is the
// client or the freelancer. limit is clamped to 1..MaxPageSize.
func ProfileJSON(addr address, offset, limit int) string {
	limit = clampLimit(limit)

	total := 0
	for _, id := range jobIDs {
		rec := workRecords[id]
		if rec != nil && (rec.Client == addr || rec.Freelancer == addr) {
			total++
		}
	}

	capHint := limit
	if total < capHint {
		capHint = total
	}
	items := make([]string, 0, capHint)
	if offset >= 0 && offset < total {
		seen := 0
		for i := len(jobIDs) - 1; i >= 0 && len(items) < limit; i-- {
			rec := workRecords[jobIDs[i]]
			if rec == nil || (rec.Client != addr && rec.Freelancer != addr) {
				continue
			}
			if seen < offset {
				seen++
				continue
			}
			items = append(items, workJSONObject(rec, addr))
		}
	}

	return "{" +
		"\"address\":" + jsonQuote(addr.String()) +
		",\"records\":[" + joinStrings(items, ",") + "]" +
		",\"offset\":" + strconv.Itoa(offset) +
		",\"limit\":" + strconv.Itoa(limit) +
		",\"total\":" + strconv.Itoa(total) +
		"}"
}

// StatsJSON is a placeholder until the stats slice.
func StatsJSON() string {
	return unimplementedView()
}

// Render is a placeholder until the gnoweb slice.
func Render(path string) string {
	return unimplementedView()
}
