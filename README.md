# Cryptopulse – Cryptocurrency Tracker

Cryptopulse is a React-based cryptocurrency tracking application that provides real-time market information, interactive price charts, and a personalized watchlist. It helps users explore cryptocurrency prices, monitor market movements, and view individual coin statistics through a clean dashboard.

## Features

- **Live Market Data:** View cryptocurrency prices and market statistics.
- **Top 50 Cryptocurrencies:** Browse leading cryptocurrencies ranked by market capitalization.
- **Interactive Price Charts:** Explore historical price movements across 1D, 7D, 30D, and 1Y periods.
- **Coin Details:** View individual cryptocurrency information, including price, market cap, trading volume, and supply statistics.
- **Search Functionality:** Find cryptocurrencies by name.
- **Watchlist:** Add or remove favourite cryptocurrencies.
- **Market Overview:** View market statistics and daily price movements.
- **Sorting:** Organize cryptocurrencies using available sorting options.

## Tech Stack

**Frontend**
- React.js
- JavaScript
- HTML5
- CSS3

**Libraries**
- Axios – API requests
- Recharts – Interactive charts
- React Scripts – Development and production builds

**API**
- CoinGecko Public API – Cryptocurrency market data and historical prices

## Getting Started

### Prerequisites

- Node.js
- npm
- Git

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/Shashikala-at/Cryptopulse.git
   ```

2. Navigate to the project directory:

   ```bash
   cd Cryptopulse
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Start the development server:

   ```bash
   npm start
   ```

5. Open the application:

   ```text
   http://localhost:3000
   ```

## API Integration

Cryptopulse uses the CoinGecko Public API to retrieve cryptocurrency market information and historical price data.

API documentation: https://docs.coingecko.com/

The application uses API data to display market prices, cryptocurrency details, and historical charts.

**Note:** Public API availability and request limits may affect data loading.

## Production Build

To create an optimized production build, run:

```bash
npm run build
```

The generated production files are stored in the `build` directory.

## Project Structure

```text
Cryptopulse/
├── public/
├── src/
│   ├── App.js
│   ├── App.css
│   ├── index.js
│   └── setupProxy.js
├── .gitignore
├── package.json
└── README.md
```

## Future Improvements

- Cryptocurrency news integration
- Advanced portfolio tracking
- Price alerts and notifications
- Additional market analytics

## Author

**Shashikala A T**

- GitHub: https://github.com/Shashikala-at

---

If you find this project useful, feel free to explore the repository and share your feedback.