package service

import (
	"testing"
	"time"
)

func TestChartSampleStep(t *testing.T) {
	tests := []struct {
		name          string
		availableDays int
		want          int
	}{
		{name: "empty", availableDays: 0, want: 1},
		{name: "one month", availableDays: 22, want: 1},
		{name: "three months", availableDays: 65, want: 1},
		{name: "six months", availableDays: 130, want: 1},
		{name: "one year", availableDays: 261, want: 2},
		{name: "two years", availableDays: 522, want: 3},
		{name: "five years", availableDays: 1305, want: 10},
		{name: "ten years", availableDays: 2610, want: 21},
		{name: "beyond ladder", availableDays: 20000, want: 100},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got := chartSampleStep(test.availableDays)
			if got != test.want {
				t.Fatalf("chartSampleStep(%d) = %d, want %d", test.availableDays, got, test.want)
			}
		})
	}
}

func TestSampleChartDatesEmpty(t *testing.T) {
	if sampled := sampleChartDates(nil, []time.Time{day(2026, 1, 15)}); sampled != nil {
		t.Fatalf("expected nil for empty available, got %v", sampled)
	}
}

func TestSampleChartDatesSingleDay(t *testing.T) {
	available := []time.Time{day(2026, 3, 10)}
	sampled := sampleChartDates(available, nil)
	if len(sampled) != 1 || !sampled[0].Equal(available[0]) {
		t.Fatalf("single day = %v, want %v", sampled, available)
	}
}

func TestSampleChartDatesKeepsFirstAndLast(t *testing.T) {
	available := weekdaySequence(day(2024, 1, 2), 261)
	sampled := sampleChartDates(available, nil)
	if len(sampled) == 0 {
		t.Fatal("expected sampled dates")
	}
	if !sampled[0].Equal(available[0]) {
		t.Fatalf("first = %s, want %s", sampled[0].Format("2006-01-02"), available[0].Format("2006-01-02"))
	}
	lastAvailable := available[len(available)-1]
	if !sampled[len(sampled)-1].Equal(lastAvailable) {
		t.Fatalf("last = %s, want %s", sampled[len(sampled)-1].Format("2006-01-02"), lastAvailable.Format("2006-01-02"))
	}
	if len(sampled) > maxChartPoints+5 {
		t.Fatalf("sampled %d points, want at most a little over %d", len(sampled), maxChartPoints)
	}
}

func TestSampleChartDatesIncludesForcedDates(t *testing.T) {
	available := weekdaySequence(day(2025, 1, 2), 261)
	forced := []time.Time{
		day(2025, 3, 17),
		day(2024, 6, 1),
		available[len(available)-1].AddDate(0, 0, 10),
	}
	sampled := sampleChartDates(available, forced)
	if !containsDate(sampled, day(2025, 3, 17)) {
		t.Fatal("expected forced purchase date inside the range")
	}
	if containsDate(sampled, day(2024, 6, 1)) {
		t.Fatal("did not expect a forced date before the range")
	}
}

func day(year int, month time.Month, dayNumber int) time.Time {
	return time.Date(year, month, dayNumber, 0, 0, 0, 0, time.UTC)
}

func weekdaySequence(start time.Time, count int) []time.Time {
	dates := make([]time.Time, 0, count)
	cursor := start
	for len(dates) < count {
		if cursor.Weekday() != time.Saturday && cursor.Weekday() != time.Sunday {
			dates = append(dates, cursor)
		}
		cursor = cursor.AddDate(0, 0, 1)
	}
	return dates
}

func containsDate(dates []time.Time, target time.Time) bool {
	key := target.Format("2006-01-02")
	for _, item := range dates {
		if item.Format("2006-01-02") == key {
			return true
		}
	}
	return false
}