# OrderFlow Analytics — order backlog and fulfillment

[Open interactive demo](https://dudxzz-25.github.io/orderflow-analytics-demo/)

![Order backlog dashboard](docs/cover.jpg)

## Screenshots

### Detail drill-down
![Order details](docs/screenshots/detail.jpg)

### Expanded charts
![Expanded charts](docs/screenshots/charts.jpg)

A portfolio edition of an order monitoring interface, preserving the original Portuguese visual layout, navy-and-gold palette, dense daily table, KPI cards, interactive charts and detail dialogs. The application is an offline-capable HTML, CSS and vanilla JavaScript experience with entirely synthetic data.

## Features

- Date, sales representative, transaction and category filters.
- Eight core KPIs with independent visual status thresholds.
- Daily order table, chronological charts and ordered backlog aging.
- Drill-down by KPI and day, order/customer lookup, pagination and CSV export.
- Additional operational metrics, metric dictionary, fullscreen, expanded views and session-specific alert limits.

## Architecture

`index.html` — original visual structure with neutral identification  
`ui-original.css` — original layout, responsive styles and palette  
`ui-original.js` — presentation, filters, charts and interactions  
`data-original.js` — reproducible synthetic orders and local API adapter  
`test.cjs` — synthetic data checks

Run by opening `index.html`, or start `python -m http.server 8000` and visit http://localhost:8000.

## Data and limitations

The fixed 21-day demonstration uses fictional Brazilian real (BRL) values, customers and orders. No production databases, exports, credentials, queries or live integrations are included. Events are simplified to the issue date in this dataset; metrics, thresholds and simulated statuses are illustrative, not validated production rules. Export is CSV rather than a backend-generated Excel workbook.

Run `node test.cjs` to check synthetic record reconciliation, filters and detail counts.
