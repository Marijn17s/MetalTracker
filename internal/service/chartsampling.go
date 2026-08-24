package service

import (
	"sort"
	"time"
)

const maxChartPoints = 200

// chartSampleSteps are strides in available price days, finest first.
// 5 ~ weekly, 10 ~ biweekly, 21 ~ monthly, 63 ~ quarterly.
var chartSampleSteps = []int{1, 2, 3, 5, 10, 21, 63}

func chartSampleStep(availableDays int) int {
	if availableDays <= 1 {
		return 1
	}
	for _, step := range chartSampleSteps {
		pointCount := (availableDays + step - 1) / step
		if pointCount <= maxChartPoints {
			return step
		}
	}
	step := (availableDays + maxChartPoints - 1) / maxChartPoints
	if step < 1 {
		return 1
	}
	return step
}

func sampleChartDates(available []time.Time, forced []time.Time) []time.Time {
	if len(available) == 0 {
		return nil
	}

	sortedAvailable := append([]time.Time{}, available...)
	sort.Slice(sortedAvailable, func(left, right int) bool {
		return sortedAvailable[left].Before(sortedAvailable[right])
	})

	step := chartSampleStep(len(sortedAvailable))
	seen := map[string]bool{}
	sampled := make([]time.Time, 0, maxChartPoints)

	add := func(moment time.Time) {
		day := time.Date(moment.Year(), moment.Month(), moment.Day(), 0, 0, 0, 0, time.UTC)
		key := day.Format("2006-01-02")
		if seen[key] {
			return
		}
		seen[key] = true
		sampled = append(sampled, day)
	}

	for index := 0; index < len(sortedAvailable); index += step {
		add(sortedAvailable[index])
	}

	first := sortedAvailable[0]
	last := sortedAvailable[len(sortedAvailable)-1]
	add(first)
	add(last)

	firstKey := first.Format("2006-01-02")
	lastKey := last.Format("2006-01-02")
	for _, moment := range forced {
		key := moment.UTC().Format("2006-01-02")
		if key < firstKey || key > lastKey {
			continue
		}
		add(moment)
	}

	sort.Slice(sampled, func(left, right int) bool {
		return sampled[left].Before(sampled[right])
	})
	return sampled
}