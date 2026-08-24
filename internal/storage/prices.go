package storage

import (
	"database/sql"
	"fmt"
	"time"
)

type CachedQuote struct {
	QuoteDate    string
	BaseCurrency string
	Symbol       string
	Unit         string
	PricePerUnit float64
	FetchedAt    time.Time
}

func (database *DB) GetCachedQuote(quoteDate, baseCurrency, symbol, unit string) (CachedQuote, bool, error) {
	var quote CachedQuote
	var fetchedAt string
	err := database.conn.QueryRow(`
		SELECT quote_date, base_currency, symbol, unit, price_per_unit, fetched_at
		FROM price_quotes
		WHERE quote_date = ? AND base_currency = ? AND symbol = ? AND unit = ?`,
		quoteDate, baseCurrency, symbol, unit,
	).Scan(
		&quote.QuoteDate,
		&quote.BaseCurrency,
		&quote.Symbol,
		&quote.Unit,
		&quote.PricePerUnit,
		&fetchedAt,
	)
	if err == sql.ErrNoRows {
		return quote, false, nil
	}
	if err != nil {
		return quote, false, err
	}
	parsed, err := time.Parse(time.RFC3339, fetchedAt)
	if err != nil {
		return quote, false, err
	}
	quote.FetchedAt = parsed
	return quote, true, nil
}

func (database *DB) UpsertCachedQuote(quote CachedQuote) error {
	_, err := database.conn.Exec(`
		INSERT INTO price_quotes(quote_date, base_currency, symbol, unit, price_per_unit, fetched_at)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT(quote_date, base_currency, symbol, unit)
		DO UPDATE SET price_per_unit = excluded.price_per_unit, fetched_at = excluded.fetched_at`,
		quote.QuoteDate,
		quote.BaseCurrency,
		quote.Symbol,
		quote.Unit,
		quote.PricePerUnit,
		quote.FetchedAt.UTC().Format(time.RFC3339),
	)
	return err
}

func (database *DB) ListCachedQuotesInRange(fromDate, toDate, baseCurrency, unit string) ([]CachedQuote, error) {
	rows, err := database.conn.Query(`
		SELECT quote_date, base_currency, symbol, unit, price_per_unit, fetched_at
		FROM price_quotes
		WHERE quote_date >= ? AND quote_date <= ? AND base_currency = ? AND unit = ?
		ORDER BY quote_date ASC`,
		fromDate, toDate, baseCurrency, unit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	quotes := make([]CachedQuote, 0)
	for rows.Next() {
		var quote CachedQuote
		var fetchedAt string
		if scanErr := rows.Scan(
			&quote.QuoteDate,
			&quote.BaseCurrency,
			&quote.Symbol,
			&quote.Unit,
			&quote.PricePerUnit,
			&fetchedAt,
		); scanErr != nil {
			return nil, scanErr
		}
		parsed, parseErr := time.Parse(time.RFC3339, fetchedAt)
		if parseErr != nil {
			return nil, parseErr
		}
		quote.FetchedAt = parsed
		quotes = append(quotes, quote)
	}
	return quotes, rows.Err()
}

func (database *DB) MarkDaysCovered(dates []string, baseCurrency, unit string, fetchedAt time.Time) error {
	if len(dates) == 0 {
		return nil
	}
	transaction, err := database.conn.Begin()
	if err != nil {
		return err
	}
	statement, err := transaction.Prepare(`
		INSERT INTO price_day_coverage(quote_date, base_currency, unit, fetched_at)
		VALUES (?, ?, ?, ?)
		ON CONFLICT(quote_date, base_currency, unit)
		DO UPDATE SET fetched_at = excluded.fetched_at`)
	if err != nil {
		_ = transaction.Rollback()
		return err
	}
	defer statement.Close()

	fetchedAtText := fetchedAt.UTC().Format(time.RFC3339)
	for _, dateKey := range dates {
		if _, execErr := statement.Exec(dateKey, baseCurrency, unit, fetchedAtText); execErr != nil {
			_ = transaction.Rollback()
			return execErr
		}
	}
	if commitErr := transaction.Commit(); commitErr != nil {
		return fmt.Errorf("commit price day coverage: %w", commitErr)
	}
	return nil
}

func (database *DB) CoveredDays(fromDate, toDate, baseCurrency, unit string) (map[string]bool, error) {
	rows, err := database.conn.Query(`
		SELECT quote_date
		FROM price_day_coverage
		WHERE quote_date >= ? AND quote_date <= ? AND base_currency = ? AND unit = ?`,
		fromDate, toDate, baseCurrency, unit,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	covered := map[string]bool{}
	for rows.Next() {
		var dateKey string
		if scanErr := rows.Scan(&dateKey); scanErr != nil {
			return nil, scanErr
		}
		covered[dateKey] = true
	}
	return covered, rows.Err()
}