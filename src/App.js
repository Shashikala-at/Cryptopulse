
import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  Area,
  AreaChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import "./App.css";

const API_URL = "/api/v3";

const RANGE_OPTIONS = {
  "1D": 1,
  "7D": 7,
  "30D": 30,
  "1Y": 365
};

// ==========================================
// API CACHE AND REQUEST PROTECTION
// ==========================================

const apiCache = new Map();
const pendingRequests = new Map();

let apiCooldownUntil = 0;

const getApiData = async (key, url, config = {}, cacheDuration = 300000) => {
  const cached = apiCache.get(key);

  // Use valid cached data first.
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Avoid duplicate requests for the same endpoint.
  if (pendingRequests.has(key)) {
    return pendingRequests.get(key);
  }

  // If CoinGecko is rate-limiting us, use stale cached data if available.
  if (Date.now() < apiCooldownUntil) {
    if (cached) {
      return cached.data;
    }

    const error = new Error("CoinGecko request cooldown is active.");
    error.isRateLimited = true;
    throw error;
  }

  const request = axios
    .get(url, config)
    .then((response) => {
      apiCache.set(key, {
        data: response.data,
        expiresAt: Date.now() + cacheDuration
      });

      return response.data;
    })
    .catch((error) => {
      if (error.response?.status === 429) {
        const retryAfter = Number(error.response.headers?.["retry-after"]);

        const cooldownMs =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : 60000;

        apiCooldownUntil = Math.max(
          apiCooldownUntil,
          Date.now() + cooldownMs
        );

        error.isRateLimited = true;
      }

      // If a request fails, use the last successful response if available.
      if (cached) {
        return cached.data;
      }

      throw error;
    })
    .finally(() => {
      pendingRequests.delete(key);
    });

  pendingRequests.set(key, request);

  return request;
};

// ==========================================
// FORMATTING HELPERS
// ==========================================

const money = (value) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: Number(value) < 1 ? 8 : 2
  }).format(Number(value));
};

const compact = (value) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2
  }).format(Number(value));
};

const percentage = (value) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }

  return `${Number(value).toFixed(2)}%`;
};

const dateLabel = (timestamp, range) => {
  const date = new Date(timestamp);

  if (range === "1D") {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  if (range === "1Y") {
    return date.toLocaleDateString([], {
      month: "short",
      year: "2-digit"
    });
  }

  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric"
  });
};

// ==========================================
// APP
// ==========================================

function App() {
  const [coins, setCoins] = useState([]);

  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("favorites"));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("market_cap");
  const [activePage, setActivePage] = useState("market");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const [selectedCoin, setSelectedCoin] = useState(null);
  const [coinDetails, setCoinDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [chartRange, setChartRange] = useState("7D");
  const [chartData, setChartData] = useState([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState("");
  const [chartFallback, setChartFallback] = useState(false);
  const [chartRetryKey, setChartRetryKey] = useState(0);

  // ==========================================
  // FETCH MARKET DATA
  // ==========================================

  const fetchCoins = useCallback(async (manual = false) => {
    if (manual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setMarketError("");

    try {
      const data = await getApiData(
        "market:top50",
        `${API_URL}/coins/markets`,
        {
          params: {
            vs_currency: "usd",
            order: "market_cap_desc",
            per_page: 50,
            page: 1,
            sparkline: true,
            price_change_percentage: "24h"
          },
          timeout: 20000
        },
        60000
      );

      if (!Array.isArray(data)) {
        throw new Error("Unexpected market data response.");
      }

      setCoins(data);
      setLastUpdated(new Date());
    } catch (error) {
      console.error("Market data error:", error);

      setMarketError(
        error.isRateLimited
          ? "CoinGecko is temporarily limiting requests. Please wait before refreshing."
          : "Unable to load market data. Please check your connection and try again."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCoins();
  }, [fetchCoins]);

  // ==========================================
  // WATCHLIST
  // ==========================================

  const toggleFavorite = (coinId) => {
    setFavorites((previous) => {
      const updated = previous.includes(coinId)
        ? previous.filter((id) => id !== coinId)
        : [...previous, coinId];

      try {
        localStorage.setItem("favorites", JSON.stringify(updated));
      } catch (error) {
        console.error("Unable to save watchlist:", error);
      }

      return updated;
    });
  };

  // ==========================================
  // COIN DETAILS
  // ==========================================

  useEffect(() => {
    const coinId = selectedCoin?.id;

    if (!coinId) {
      setCoinDetails(null);
      setDetailsLoading(false);
      return;
    }

    let active = true;

    const fetchDetails = async () => {
      setDetailsLoading(true);

      try {
        const data = await getApiData(
          `details:${coinId}`,
          `${API_URL}/coins/${coinId}`,
          {
            params: {
              localization: false,
              tickers: false,
              market_data: true,
              community_data: false,
              developer_data: false,
              sparkline: false
            },
            timeout: 20000
          },
          30 * 60 * 1000
        );

        if (active) {
          setCoinDetails(data);
        }
      } catch (error) {
        console.error("Coin details error:", error);

        // The selected coin remains usable through its market data.
        if (active) {
          setCoinDetails(null);
        }
      } finally {
        if (active) {
          setDetailsLoading(false);
        }
      }
    };

    fetchDetails();

    return () => {
      active = false;
    };
  }, [selectedCoin?.id]);

  // ==========================================
  // SPARKLINE FALLBACK
  // ==========================================

  const getSparklineFallback = (coin, range) => {
    const prices = coin?.sparkline_in_7d?.price;

    if (!Array.isArray(prices) || prices.length === 0) {
      return [];
    }

    const now = Date.now();
    const sevenDays = 7 * 24 * 60 * 60 * 1000;

    return prices
      .filter((price) => Number.isFinite(Number(price)))
      .map((price, index) => {
        const timestamp =
          now - sevenDays + (index / Math.max(prices.length - 1, 1)) * sevenDays;

        return {
          timestamp,
          date: dateLabel(timestamp, range),
          price: Number(price)
        };
      });
  };

  // ==========================================
  // HISTORICAL PRICE CHART
  // ==========================================

  useEffect(() => {
    const coin = selectedCoin;
    const coinId = coin?.id;

    if (!coinId) {
      setChartData([]);
      return;
    }

    let active = true;

    const fetchHistoricalData = async () => {
      setChartLoading(true);
      setChartError("");
      setChartFallback(false);

      try {
        const data = await getApiData(
          `chart:${coinId}:${chartRange}`,
          `${API_URL}/coins/${coinId}/market_chart`,
          {
            params: {
              vs_currency: "usd",
              days: RANGE_OPTIONS[chartRange]
            },
            timeout: 25000
          },
          10 * 60 * 1000
        );

        const prices = data?.prices || [];

        const formatted = prices
          .filter(
            (item) =>
              Array.isArray(item) &&
              Number.isFinite(Number(item[0])) &&
              Number.isFinite(Number(item[1]))
          )
          .map(([timestamp, price]) => ({
            timestamp,
            date: dateLabel(timestamp, chartRange),
            price: Number(price)
          }));

        if (formatted.length === 0) {
          throw new Error("No historical price data returned.");
        }

        if (active) {
          setChartData(formatted);
          setChartFallback(false);
          setChartError("");
        }
      } catch (error) {
        console.error("Historical chart error:", error);

        if (!active) return;

        // Use the 7-day market sparkline if the historical endpoint fails.
        const fallbackData = getSparklineFallback(coin, chartRange);

        if (fallbackData.length > 0) {
          setChartData(fallbackData);
          setChartFallback(true);
          setChartError("");
        } else {
          setChartData([]);
          setChartFallback(false);
          setChartError(
            error.isRateLimited
              ? "Historical data is temporarily limited. Please try again later."
              : "Historical price data is currently unavailable for this coin."
          );
        }
      } finally {
        if (active) {
          setChartLoading(false);
        }
      }
    };

    fetchHistoricalData();

    return () => {
      active = false;
    };
  }, [selectedCoin, chartRange, chartRetryKey]);

  const retryChart = () => {
    setChartRetryKey((previous) => previous + 1);
  };

  // ==========================================
  // NAVIGATION
  // ==========================================

  const openCoin = (coin) => {
    // Immediately open using the market data already available.
    setSelectedCoin(coin);
    setCoinDetails(null);
    setChartData([]);
    setChartRange("7D");
    setChartRetryKey(0);
    setChartError("");
    setChartFallback(false);
    setActivePage("detail");

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  };

  const goBack = () => {
    setSelectedCoin(null);
    setCoinDetails(null);
    setChartData([]);
    setActivePage("market");

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  };

  const openMarket = () => {
    setSelectedCoin(null);
    setActivePage("market");
    setSearch("");
  };

  const openWatchlist = () => {
    setSelectedCoin(null);
    setActivePage("watchlist");
    setSearch("");
  };

  // ==========================================
  // FILTER AND SORT
  // ==========================================

  const filteredCoins = coins
    .filter((coin) => {
      const query = search.trim().toLowerCase();

      const matchesSearch =
        !query ||
        coin.name.toLowerCase().includes(query) ||
        coin.symbol.toLowerCase().includes(query);

      const matchesFavorites =
        activePage !== "watchlist" || favorites.includes(coin.id);

      return matchesSearch && matchesFavorites;
    })
    .sort((a, b) => {
      switch (sortBy) {
        case "price":
          return (b.current_price || 0) - (a.current_price || 0);

        case "market_cap":
          return (b.market_cap || 0) - (a.market_cap || 0);

        case "change":
          return (
            (b.price_change_percentage_24h || 0) -
            (a.price_change_percentage_24h || 0)
          );

        case "name":
          return a.name.localeCompare(b.name);

        default:
          return 0;
      }
    });

  // ==========================================
  // MARKET STATISTICS
  // ==========================================

  const totalMarketCap = coins.reduce(
    (sum, coin) => sum + (coin.market_cap || 0),
    0
  );

  const totalVolume = coins.reduce(
    (sum, coin) => sum + (coin.total_volume || 0),
    0
  );

  const gainers = coins.filter(
    (coin) => (coin.price_change_percentage_24h || 0) > 0
  ).length;

  const losers = coins.filter(
    (coin) => (coin.price_change_percentage_24h || 0) < 0
  ).length;

  const topPerformer = [...coins].sort(
    (a, b) =>
      (b.price_change_percentage_24h || 0) -
      (a.price_change_percentage_24h || 0)
  )[0];

  const lowestPerformer = [...coins].sort(
    (a, b) =>
      (a.price_change_percentage_24h || 0) -
      (b.price_change_percentage_24h || 0)
  )[0];

  // ==========================================
  // CUSTOM CHART TOOLTIP
  // ==========================================

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload || !payload.length) return null;

    return (
      <div className="chart-tooltip">
        <span>{label}</span>
        <strong>{money(payload[0].value)}</strong>
      </div>
    );
  };

  // ==========================================
  // COIN TABLE
  // ==========================================

  const CoinTable = ({ data }) => (
    <div className="table-wrapper">
      <table className="crypto-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Asset</th>
            <th>Price</th>
            <th>24h Change</th>
            <th>24h Volume</th>
            <th>Market Cap</th>
            <th>Last 7 days</th>
            <th>Watchlist</th>
          </tr>
        </thead>

        <tbody>
          {data.map((coin) => {
            const change = coin.price_change_percentage_24h || 0;

            const sparkline =
              coin.sparkline_in_7d?.price?.map((price, index) => ({
                index,
                price
              })) || [];

            const isFavorite = favorites.includes(coin.id);

            return (
              <tr key={coin.id}>
                <td className="rank-col">
                  {coin.market_cap_rank || "—"}
                </td>

                <td>
                  <div className="asset-cell">
                    <img src={coin.image} alt={coin.name} />

                    <button
                      className="asset-link"
                      onClick={() => openCoin(coin)}
                    >
                      <div>
                        <strong>{coin.name}</strong>
                        <span>{coin.symbol.toUpperCase()}</span>
                      </div>
                    </button>
                  </div>
                </td>

                <td className="price-cell">
                  {money(coin.current_price)}
                </td>

                <td>
                  <span
                    className={`change-pill ${
                      change >= 0 ? "positive" : "negative"
                    }`}
                  >
                    {percentage(change)}
                  </span>
                </td>

                <td>{money(coin.total_volume)}</td>
                <td>${compact(coin.market_cap)}</td>

                <td>
                  <div className="sparkline">
                    {sparkline.length > 0 && (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sparkline}>
                          <Line
                            type="monotone"
                            dataKey="price"
                            stroke={change >= 0 ? "#28d6a0" : "#ff7188"}
                            strokeWidth={1.7}
                            dot={false}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </td>

                <td>
                  <button
                    className={`watchlist-button ${
                      isFavorite ? "saved" : ""
                    }`}
                    onClick={() => toggleFavorite(coin.id)}
                    title={
                      isFavorite
                        ? "Remove from watchlist"
                        : "Add to watchlist"
                    }
                    aria-label={
                      isFavorite
                        ? `Remove ${coin.name} from watchlist`
                        : `Add ${coin.name} to watchlist`
                    }
                  >
                    {isFavorite ? "★" : "☆"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  // ==========================================
  // SIDEBAR
  // ==========================================

  const Sidebar = () => (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">₿</div>

        <div>
          <h2>
            Crypto<span>Pulse</span>
          </h2>
          <p>MARKET TRACKER</p>
        </div>
      </div>

      <p className="sidebar-label">MENU</p>

      <nav className="navigation">
        <button
          className={`nav-item ${
            activePage === "market" || activePage === "detail"
              ? "active"
              : ""
          }`}
          onClick={openMarket}
        >
          <span className="nav-icon">◈</span>
          Market Overview
        </button>

        <button
          className={`nav-item ${
            activePage === "watchlist" ? "active" : ""
          }`}
          onClick={openWatchlist}
        >
          <span className="nav-icon">☆</span>
          My Watchlist
          <span className="nav-count">{favorites.length}</span>
        </button>
      </nav>

      <div className="sidebar-bottom">
        <div className="connection-indicator">
          <span className="live-dot"></span>
          <div>
            <strong>Market data</strong>
            <small>CoinGecko API</small>
          </div>
        </div>

        <p className="sidebar-footer">CryptoPulse © 2026</p>
      </div>
    </aside>
  );

  // ==========================================
  // TOPBAR
  // ==========================================

  const Topbar = ({ title, breadcrumb }) => (
    <header className="topbar">
      <div>
        <p className="breadcrumb">{breadcrumb}</p>
        <h1>{title}</h1>
      </div>

      <div className="topbar-actions">
        <div className="market-status">
          <span className="live-dot"></span>
          Live market data
        </div>

        <button
          className="refresh-button"
          onClick={() => fetchCoins(true)}
          disabled={refreshing}
        >
          <span className={`refresh-icon ${refreshing ? "spinning" : ""}`}>
            ↻
          </span>
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>
    </header>
  );

  // ==========================================
  // DASHBOARD
  // ==========================================

  const Dashboard = () => (
    <>
      <Topbar
        title={
          activePage === "watchlist" ? "My Watchlist" : "Market Overview"
        }
        breadcrumb={
          activePage === "watchlist"
            ? "Dashboard / Watchlist"
            : "Dashboard / Market"
        }
      />

      {activePage === "market" && (
        <>
          <section className="welcome-section">
            <div>
              <span className="eyebrow">CRYPTOCURRENCY MARKET</span>

              <h2>
                Track the market.
                <br />
                <span>Stay ahead.</span>
              </h2>

              <p>
                Explore cryptocurrency prices, market movements and
                your favorite assets in one place.
              </p>
            </div>

            <div className="welcome-art">
              <div className="orbit"></div>
              <div className="orbit orbit-two"></div>
              <div className="crypto-symbol">₿</div>
              <span className="floating-symbol symbol-eth">Ξ</span>
              <span className="floating-symbol symbol-btc">₿</span>
            </div>
          </section>

          <section className="stats-grid">
            <div className="stat-card">
              <div className="stat-top">
                Tracked market cap
                <span className="stat-icon purple">◈</span>
              </div>
              <h3>${compact(totalMarketCap)}</h3>
              <p>Top {coins.length} tracked coins</p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                24h trading volume
                <span className="stat-icon blue">↕</span>
              </div>
              <h3>${compact(totalVolume)}</h3>
              <p>Top {coins.length} tracked coins</p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                Market gainers
                <span className="stat-icon green">↗</span>
              </div>
              <h3 className="positive-text">{gainers}</h3>
              <p>Coins up in the last 24 hours</p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                Market losers
                <span className="stat-icon red">↘</span>
              </div>
              <h3 className="negative-text">{losers}</h3>
              <p>Coins down in the last 24 hours</p>
            </div>
          </section>

          <section className="market-highlights">
            <div className="highlight-card">
              <div className="highlight-heading">
                <span className="highlight-icon green">↗</span>
                Top performer
              </div>

              {topPerformer && (
                <div className="highlight-coin">
                  <img src={topPerformer.image} alt={topPerformer.name} />
                  <div>
                    <strong>{topPerformer.name}</strong>
                    <small>{topPerformer.symbol.toUpperCase()}</small>
                  </div>
                  <strong className="positive-text">
                    {percentage(topPerformer.price_change_percentage_24h)}
                  </strong>
                </div>
              )}
            </div>

            <div className="highlight-card">
              <div className="highlight-heading">
                <span className="highlight-icon red">↘</span>
                Lowest performer
              </div>

              {lowestPerformer && (
                <div className="highlight-coin">
                  <img
                    src={lowestPerformer.image}
                    alt={lowestPerformer.name}
                  />
                  <div>
                    <strong>{lowestPerformer.name}</strong>
                    <small>{lowestPerformer.symbol.toUpperCase()}</small>
                  </div>
                  <strong className="negative-text">
                    {percentage(lowestPerformer.price_change_percentage_24h)}
                  </strong>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <section className="market-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">
              {activePage === "watchlist"
                ? "YOUR COLLECTION"
                : "EXPLORE ASSETS"}
            </span>

            <h2>
              {activePage === "watchlist"
                ? "Your Watchlist"
                : "Cryptocurrency Market"}
            </h2>

            <p>
              {activePage === "watchlist"
                ? "Track the cryptocurrencies you have saved."
                : "Prices and performance of the top 50 cryptocurrencies."}
            </p>
          </div>

          <span className="last-updated">
            {lastUpdated
              ? `Updated ${lastUpdated.toLocaleTimeString()}`
              : "Waiting for market data"}
          </span>
        </div>

        <div className="toolbar">
          <div className="search-box">
            <span>⌕</span>

            <input
              type="text"
              placeholder="Search by coin name or symbol..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            {search && (
              <button
                className="clear-search"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <select
            className="sort-select"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
          >
            <option value="market_cap">Market cap: High to low</option>
            <option value="price">Price: High to low</option>
            <option value="change">24h change: High to low</option>
            <option value="name">Name: A to Z</option>
          </select>
        </div>

        {marketError && (
          <div className="error-banner">
            <span>!</span>
            <p>{marketError}</p>
            <button onClick={() => fetchCoins(true)}>Retry</button>
          </div>
        )}

        {loading ? (
          <div className="loading-state">
            <div className="loader"></div>
            <h3>Loading market data...</h3>
            <p>Fetching the latest cryptocurrency prices.</p>
          </div>
        ) : filteredCoins.length > 0 ? (
          <>
            <CoinTable data={filteredCoins} />

            <div className="table-footer">
              <span>
                Showing {filteredCoins.length} of {coins.length} assets
              </span>
              <span>Data provided by CoinGecko</span>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <span>☆</span>
            <h3>
              {activePage === "watchlist"
                ? "Your watchlist is empty"
                : "No cryptocurrencies found"}
            </h3>

            <p>
              {activePage === "watchlist"
                ? "Add coins to your watchlist using the star button."
                : "Try searching with another coin name or symbol."}
            </p>

            {activePage === "watchlist" && (
              <button onClick={openMarket}>Explore Market</button>
            )}
          </div>
        )}
      </section>

      <footer className="page-footer">
        <span>CryptoPulse</span>
        <span>Market information powered by CoinGecko</span>
      </footer>
    </>
  );

  // ==========================================
  // COIN DETAIL PAGE
  // ==========================================

  const DetailPage = () => {
    if (!selectedCoin) return null;

    const market = coinDetails?.market_data;

    // Market-list values are the primary fallback.
    const price =
      market?.current_price?.usd ?? selectedCoin.current_price;

    const change =
      market?.price_change_percentage_24h ??
      selectedCoin.price_change_percentage_24h;

    const description = coinDetails?.description?.en
      ? coinDetails.description.en.replace(/<[^>]*>/g, "").trim()
      : "";

    const circulating =
      market?.circulating_supply ?? selectedCoin.circulating_supply;

    const totalSupply =
      market?.total_supply ?? selectedCoin.total_supply;

    const maxSupply =
      market?.max_supply ?? selectedCoin.max_supply;

    const marketCap =
      market?.market_cap?.usd ?? selectedCoin.market_cap;

    const volume =
      market?.total_volume?.usd ?? selectedCoin.total_volume;

    const high =
      market?.high_24h?.usd ?? selectedCoin.high_24h;

    const low =
      market?.low_24h?.usd ?? selectedCoin.low_24h;

    const ath =
      market?.ath?.usd ?? selectedCoin.ath;

    return (
      <>
        <Topbar
          title={`${selectedCoin.name} Analytics`}
          breadcrumb={`Dashboard / ${selectedCoin.name}`}
        />

        <div className="detail-page">
          <button className="back-button" onClick={goBack}>
            ← Back to market
          </button>

          <section className="detail-hero">
            <div className="detail-coin-heading">
              <img src={selectedCoin.image} alt={selectedCoin.name} />

              <div>
                <div className="detail-name-row">
                  <h2>{selectedCoin.name}</h2>
                  <span className="coin-symbol-badge">
                    {selectedCoin.symbol.toUpperCase()}
                  </span>
                </div>

                <p>
                  Rank #{selectedCoin.market_cap_rank || "—"} · Cryptocurrency
                </p>
              </div>
            </div>

            <button
              className={`detail-favorite ${
                favorites.includes(selectedCoin.id) ? "saved" : ""
              }`}
              onClick={() => toggleFavorite(selectedCoin.id)}
            >
              {favorites.includes(selectedCoin.id)
                ? "★ Added to Watchlist"
                : "☆ Add to Watchlist"}
            </button>
          </section>

          {detailsLoading && (
            <p className="muted">
              Loading additional information. Available market data is shown below.
            </p>
          )}

          <section className="detail-price-card">
            <div>
              <span className="eyebrow">CURRENT PRICE</span>
              <h2>{money(price)}</h2>

              <span
                className={
                  Number(change) >= 0 ? "positive-text" : "negative-text"
                }
              >
                {Number(change) >= 0 ? "↗" : "↘"} {percentage(change)} (24h)
              </span>
            </div>

            <div className="detail-price-note">
              <span className="live-dot"></span>
              Latest available market price
            </div>
          </section>

          <section className="detail-stats-grid">
            <div className="detail-stat-card">
              <span>Market capitalization</span>
              <strong>${compact(marketCap)}</strong>
            </div>

            <div className="detail-stat-card">
              <span>24h trading volume</span>
              <strong>${compact(volume)}</strong>
            </div>

            <div className="detail-stat-card">
              <span>24h high</span>
              <strong>{money(high)}</strong>
            </div>

            <div className="detail-stat-card">
              <span>24h low</span>
              <strong>{money(low)}</strong>
            </div>
          </section>

          <section className="analytics-card">
            <div className="analytics-heading">
              <div>
                <span className="eyebrow">PRICE PERFORMANCE</span>
                <h2>Historical Price Chart</h2>
                <p>Historical price movements in USD.</p>
              </div>

              <div className="time-range-controls">
                {Object.keys(RANGE_OPTIONS).map((range) => (
                  <button
                    key={range}
                    className={`range-button ${
                      chartRange === range ? "active" : ""
                    }`}
                    onClick={() => setChartRange(range)}
                  >
                    {range}
                  </button>
                ))}
              </div>
            </div>

            {chartLoading ? (
              <div className="chart-loading">
                <div className="loader"></div>
                Loading historical prices...
              </div>
            ) : chartData.length > 0 ? (
              <>
                {chartFallback && (
                  <p className="muted">
                    Showing the available 7-day market price trend because
                    detailed historical data could not be loaded.
                  </p>
                )}

                <div className="large-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      margin={{ top: 10, right: 15, left: 10, bottom: 5 }}
                    >
                      <defs>
                        <linearGradient
                          id="priceGradient"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#8b79ff"
                            stopOpacity={0.35}
                          />
                          <stop
                            offset="100%"
                            stopColor="#8b79ff"
                            stopOpacity={0.01}
                          />
                        </linearGradient>
                      </defs>

                      <XAxis
                        dataKey="date"
                        stroke="#75839d"
                        tick={{ fill: "#8e9bb3", fontSize: 10 }}
                        minTickGap={35}
                      />

                      <YAxis
                        orientation="right"
                        stroke="#75839d"
                        tick={{ fill: "#8e9bb3", fontSize: 10 }}
                        tickFormatter={(value) =>
                          `$${Number(value).toLocaleString("en-US", {
                            maximumFractionDigits: 2
                          })}`
                        }
                        domain={["auto", "auto"]}
                        width={85}
                      />

                      <Tooltip content={<CustomTooltip />} />

                      <Area
                        type="monotone"
                        dataKey="price"
                        stroke="#9886ff"
                        strokeWidth={2}
                        fill="url(#priceGradient)"
                        activeDot={{ r: 5, fill: "#b4a7ff" }}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div className="chart-error">
                <span>!</span>
                <p>
                  {chartError ||
                    "Historical chart data is not currently available. You can still view this coin's market information."}
                </p>
                <button onClick={retryChart}>Retry</button>
              </div>
            )}

            <div className="chart-bottom-note">
              <span>{selectedCoin.name} price history</span>
              <span>
                Currency: USD ·{" "}
                {chartFallback ? "7D fallback data" : `Period: ${chartRange}`}
              </span>
            </div>
          </section>

          <section className="supply-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">TOKEN INFORMATION</span>
                <h2>Supply Information</h2>
              </div>
            </div>

            <div className="detail-stats-grid supply-grid">
              <div className="detail-stat-card">
                <span>Circulating supply</span>
                <strong>{compact(circulating)}</strong>
              </div>

              <div className="detail-stat-card">
                <span>Total supply</span>
                <strong>{compact(totalSupply)}</strong>
              </div>

              <div className="detail-stat-card">
                <span>Maximum supply</span>
                <strong>{compact(maxSupply)}</strong>
              </div>

              <div className="detail-stat-card">
                <span>All-time high</span>
                <strong>{money(ath)}</strong>
              </div>
            </div>
          </section>

          <section className="description-card">
            <span className="eyebrow">ABOUT THIS ASSET</span>
            <h2>About {selectedCoin.name}</h2>

            {description ? (
              <p>{description.slice(0, 1800)}</p>
            ) : (
              <p>
                {detailsLoading
                  ? "Loading coin description..."
                  : "A description is not currently available from CoinGecko. Market statistics and available price history are still displayed above."}
              </p>
            )}

            {coinDetails?.links?.homepage?.[0] && (
              <a
                className="official-link"
                href={coinDetails.links.homepage[0]}
                target="_blank"
                rel="noreferrer"
              >
                Visit official website ↗
              </a>
            )}
          </section>
        </div>

        <footer className="page-footer">
          <span>CryptoPulse</span>
          <span>Market information powered by CoinGecko</span>
        </footer>
      </>
    );
  };

  // ==========================================
  // MAIN APP
  // ==========================================

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main-content">
        {activePage === "detail" ? <DetailPage /> : <Dashboard />}
      </main>
    </div>
  );
}

export default App;
