package price

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"MetalTracker/internal/storage"
)

type stubProvider struct {
	latest         Quote
	err            error
	latestCalls    int
	timeframeCalls int
}

func (stub *stubProvider) Latest(ctx context.Context, base string, symbols []string) (Quote, error) {
	stub.latestCalls++
	if stub.err != nil {
		return Quote{}, stub.err
	}
	return stub.latest, nil
}

func (stub *stubProvider) Historical(ctx context.Context, date time.Time, base string, symbols []string) (Quote, error) {
	return stub.Latest(ctx, base, symbols)
}

func (stub *stubProvider) Timeframe(ctx context.Context, from, to time.Time, base string, symbols []string) ([]Quote, error) {
	stub.timeframeCalls++
	if stub.err != nil {
		return nil, stub.err
	}
	quotes := make([]Quote, 0)
	for cursor := time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, time.UTC); !cursor.After(to); cursor = cursor.AddDate(0, 0, 1) {
		if cursor.Weekday() == time.Saturday || cursor.Weekday() == time.Sunday {
			continue
		}
		rates := map[string]float64{"XAU": 2000, "XAG": 30}
		if stub.latest.Rates != nil {
			rates = stub.latest.Rates
		}
		quotes = append(quotes, Quote{
			Base:      base,
			Date:      cursor.Format("2006-01-02"),
			Timestamp: cursor,
			Rates:     rates,
		})
	}
	return quotes, nil
}

func TestCachedProviderPartialOnUpstreamFailure(t *testing.T) {
	dir := t.TempDir()
	cacheDB, err := storage.OpenPriceCache(filepath.Join(dir, "prices.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer cacheDB.Close()

	now := time.Now().UTC()
	if err := cacheDB.UpsertCachedQuote(storage.CachedQuote{
		QuoteDate:    liveQuoteDateKey,
		BaseCurrency: "EUR",
		Symbol:       "XAU",
		Unit:         quoteUnitKilogram,
		PricePerUnit: 3000,
		FetchedAt:    now.Add(-time.Hour),
	}); err != nil {
		t.Fatal(err)
	}

	provider := NewCachedProvider(&stubProvider{err: errors.New("network down")}, cacheDB)
	quote, err := provider.Latest(context.Background(), "EUR", []string{"XAU", "XAG"})
	if err != nil {
		t.Fatalf("expected partial quote, got error: %v", err)
	}
	if !quote.IsPartial || !quote.IsStale {
		t.Fatalf("expected partial stale quote, got %+v", quote)
	}
	if quote.Rates["XAU"] != 3000 {
		t.Fatalf("expected cached XAU, got %v", quote.Rates["XAU"])
	}
}

func TestCachedProviderReusesQuoteInCurrentHour(t *testing.T) {
	cacheDB := openTestPriceCache(t)
	defer cacheDB.Close()

	now := time.Now().UTC()
	for _, symbol := range []string{"XAU", "XAG"} {
		if err := cacheDB.UpsertCachedQuote(storage.CachedQuote{
			QuoteDate:    liveQuoteDateKey,
			BaseCurrency: "EUR",
			Symbol:       symbol,
			Unit:         quoteUnitKilogram,
			PricePerUnit: 1000,
			FetchedAt:    now,
		}); err != nil {
			t.Fatal(err)
		}
	}

	stub := &stubProvider{err: errors.New("should not be called")}
	provider := NewCachedProvider(stub, cacheDB)
	quote, err := provider.Latest(context.Background(), "EUR", []string{"XAU", "XAG"})
	if err != nil {
		t.Fatalf("expected cached quote, got error: %v", err)
	}
	if stub.latestCalls != 0 {
		t.Fatalf("expected cache hit without upstream call, got %d calls", stub.latestCalls)
	}
	if quote.IsStale || !quote.CacheHit {
		t.Fatalf("expected fresh cache hit, got %+v", quote)
	}
	if !quote.FetchedAt.Equal(quote.FetchedAt.Truncate(time.Hour)) {
		t.Fatalf("expected hour-aligned fetchedAt, got %s", quote.FetchedAt.Format(time.RFC3339))
	}
}

func TestCachedProviderRefetchesAfterHourBoundary(t *testing.T) {
	cacheDB := openTestPriceCache(t)
	defer cacheDB.Close()

	previousHour := time.Now().UTC().Add(-time.Hour)
	if err := cacheDB.UpsertCachedQuote(storage.CachedQuote{
		QuoteDate:    liveQuoteDateKey,
		BaseCurrency: "EUR",
		Symbol:       "XAU",
		Unit:         quoteUnitKilogram,
		PricePerUnit: 1000,
		FetchedAt:    previousHour,
	}); err != nil {
		t.Fatal(err)
	}

	fetchedAt := time.Date(2026, 8, 24, 15, 7, 42, 0, time.UTC)
	stub := &stubProvider{latest: Quote{
		Base:      "EUR",
		Timestamp: fetchedAt,
		Rates:     map[string]float64{"XAU": 2500},
	}}
	provider := NewCachedProvider(stub, cacheDB)
	quote, err := provider.Latest(context.Background(), "EUR", []string{"XAU"})
	if err != nil {
		t.Fatalf("expected refreshed quote, got error: %v", err)
	}
	if stub.latestCalls != 1 {
		t.Fatalf("expected one upstream call, got %d", stub.latestCalls)
	}
	hourStamp := time.Date(2026, 8, 24, 15, 0, 0, 0, time.UTC)
	if !quote.FetchedAt.Equal(hourStamp) || !quote.Timestamp.Equal(hourStamp) {
		t.Fatalf("expected :00:00 stamps, got fetchedAt=%s timestamp=%s", quote.FetchedAt, quote.Timestamp)
	}
	if quote.Rates["XAU"] != 2500 {
		t.Fatalf("expected refreshed XAU, got %v", quote.Rates["XAU"])
	}
}

func TestNextLiveQuotePollAt(t *testing.T) {
	now := time.Date(2026, 8, 24, 14, 37, 12, 0, time.UTC)
	next := NextLiveQuotePollAt(now)
	want := time.Date(2026, 8, 24, 15, 0, 8, 0, time.UTC)
	if !next.Equal(want) {
		t.Fatalf("next poll = %s, want %s", next, want)
	}
}

func TestCachedProviderTimeframeReusesCoverage(t *testing.T) {
	cacheDB := openTestPriceCache(t)
	defer cacheDB.Close()

	from := time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC)
	to := time.Date(2026, 1, 12, 0, 0, 0, 0, time.UTC)
	stub := &stubProvider{}
	provider := NewCachedProvider(stub, cacheDB)

	first, err := provider.Timeframe(context.Background(), from, to, "EUR", []string{"XAU", "XAG"})
	if err != nil {
		t.Fatalf("first timeframe: %v", err)
	}
	if stub.timeframeCalls != 1 {
		t.Fatalf("expected one upstream call, got %d", stub.timeframeCalls)
	}
	if len(first) == 0 {
		t.Fatal("expected weekday quotes")
	}

	second, err := provider.Timeframe(context.Background(), from, to, "EUR", []string{"XAU", "XAG"})
	if err != nil {
		t.Fatalf("second timeframe: %v", err)
	}
	if stub.timeframeCalls != 1 {
		t.Fatalf("expected cache hit with no extra upstream call, got %d", stub.timeframeCalls)
	}
	if len(second) != len(first) {
		t.Fatalf("cached quotes = %d, want %d", len(second), len(first))
	}
}

func TestCachedProviderTimeframeCoverageAllowsWeekendGaps(t *testing.T) {
	cacheDB := openTestPriceCache(t)
	defer cacheDB.Close()

	from := time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC) // Friday
	to := time.Date(2026, 1, 5, 0, 0, 0, 0, time.UTC)   // Monday
	stub := &stubProvider{}
	provider := NewCachedProvider(stub, cacheDB)

	quotes, err := provider.Timeframe(context.Background(), from, to, "EUR", []string{"XAU", "XAG"})
	if err != nil {
		t.Fatalf("timeframe: %v", err)
	}
	if len(quotes) != 2 {
		t.Fatalf("expected Friday and Monday quotes, got %d", len(quotes))
	}

	covered, err := cacheDB.CoveredDays("2026-01-02", "2026-01-05", "EUR", quoteUnitKilogram)
	if err != nil {
		t.Fatal(err)
	}
	if len(covered) != 4 {
		t.Fatalf("expected 4 covered calendar days including weekend, got %d", len(covered))
	}

	stub.err = errors.New("should not be called")
	cached, err := provider.Timeframe(context.Background(), from, to, "EUR", []string{"XAU", "XAG"})
	if err != nil {
		t.Fatalf("cached timeframe: %v", err)
	}
	if stub.timeframeCalls != 1 {
		t.Fatalf("expected no second upstream call, got %d", stub.timeframeCalls)
	}
	if len(cached) != 2 {
		t.Fatalf("cached quotes = %d, want 2", len(cached))
	}
}

func openTestPriceCache(t *testing.T) *storage.DB {
	t.Helper()
	cacheDB, err := storage.OpenPriceCache(filepath.Join(t.TempDir(), "prices.db"))
	if err != nil {
		t.Fatal(err)
	}
	return cacheDB
}
