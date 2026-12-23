![OrderFlow — portfolio cover](docs/cover.jpg)

# OrderFlow — fulfillment analytics & scenario simulation

**[Open the interactive live demo](https://dudxzz-25.github.io/orderflow-analytics-demo/)** · [View screenshots](#screenshots) · No installation required


A standalone portfolio demonstration of order-backlog monitoring and operational decision support. Built with HTML, CSS and vanilla JavaScript; no dependencies, server, authentication or database connection are required.

**All orders, customers, values and dates are generated from a fixed pseudo-random seed.** This is an independent demonstration, not an employer's system, export or source code. It contains no actual business records or production credentials.

## Run
Open `index.html` in a modern browser after cloning/downloading this repository. Alternatively run `python -m http.server 8000` in the repository and open http://localhost:8000.

## Features
- Fixed snapshot of 21 days of fictional order cohorts; deterministic data generation.
- Filters for date, region and product category, recalculating KPIs and pipeline distributions together.
- Order explorer with customer/order search, stage filter and filtered CSV export.
- Prioritized backlog aging and cohort chart showing issued, completed and open orders.
- What-if simulation with independently adjustable incoming demand, processing capacity and horizon.
- Metric dictionary, responsive design and empty-state handling.

## Data model
Each unique order has an issue date, synthetic customer ID, region, category, current stage, amount (USD), units and snapshot age. The cohort chart does **not** represent historical completion dates: it shows current stages grouped by date of issue. Completed and open are mutually exclusive. The snapshot date is 2026-06-30.

## Architecture
`index.html` → accessible dashboard layout  
`styles.css` → responsive UI and print styles  
`app.js` → deterministic dataset, filters, aggregation, rendering, export and simulation

The simulator uses `processed = min(backlog + arrivals, capacity)` and `next backlog = backlog + arrivals - processed`. No commercial claims are made about production throughput or cost savings. The example deliberately omits real ERP integrations, production access controls and proprietary business rules.

## Validation
Run `node test.cjs` to validate deterministic records, reconciliation, filter behavior, search, CSV serialization, scenario calculation and empty results using a lightweight DOM test harness. Manual browser validation is recommended before production use.


## Screenshots

Captured from the running GitHub Pages application. All displayed data is generated for demonstration purposes.

### Fulfillment overview

![OrderFlow dashboard with synthetic KPIs, workflow stages and order aging](docs/screenshots/overview.jpg)

### Order explorer

![Order explorer filtered to North region, showing 145 synthetic orders](docs/screenshots/explorer.jpg)

### What-if simulator

![Capacity scenario with 18 arrivals per day, 25 daily processing slots and 14-day horizon](docs/screenshots/simulator.jpg)

Browser validation: the North-region filter returned 145 of 440 synthetic orders. The scenario recalculated the initial backlog of 178 to 80 after 14 days (350 processed). All figures are from synthetic data, not business results.
