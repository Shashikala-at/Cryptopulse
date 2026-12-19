import React, { useEffect, useState } from "react";
import axios from "axios";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import "./App.css";

function App() {
  const [coins, setCoins] = useState([]);
  const [favorites, setFavorites] = useState(
    JSON.parse(localStorage.getItem("favorites")) || []
  );
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Fetch crypto data
  useEffect(() => {
    const fetchCoins = async () => {
      setLoading(true);
      try {
        const res = await axios.get(
          "https://api.coingecko.com/api/v3/coins/markets",
          {
            params: {
              vs_currency: "usd",
              order: "market_cap_desc",
              per_page: 10,
              page: 1,
              sparkline: true,
            },
          }
        );
        setCoins(res.data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchCoins();
  }, []);

  // Handle favorites
  const toggleFavorite = (coinId) => {
    let updatedFavorites;
    if (favorites.includes(coinId)) {
      updatedFavorites = favorites.filter((id) => id !== coinId);
    } else {
      updatedFavorites = [...favorites, coinId];
    }
    setFavorites(updatedFavorites);
    localStorage.setItem("favorites", JSON.stringify(updatedFavorites));
  };

  const filteredCoins = coins.filter((coin) =>
    coin.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="App">
      <h1 className="title">💰 Cryptocurrency Tracker</h1>
      <input
        type="text"
        className="search"
        placeholder="🔍 Search for a coin..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {loading ? (
        <p className="loading">Loading live crypto data...</p>
      ) : (
        <div className="coin-grid">
          {filteredCoins.map((coin) => (
            <div
              key={coin.id}
              className={`coin-card ${
                favorites.includes(coin.id) ? "favorite" : ""
              }`}
            >
              <img src={coin.image} alt={coin.name} className="coin-img" />
              <h2>{coin.name}</h2>
              <p className="symbol">{coin.symbol.toUpperCase()}</p>
              <p className="price">💵 ${coin.current_price.toLocaleString()}</p>
              <p
                className={`change ${
                  coin.price_change_percentage_24h >= 0 ? "positive" : "negative"
                }`}
              >
                {coin.price_change_percentage_24h.toFixed(2)}%
              </p>
              <button
                className="fav-btn"
                onClick={() => toggleFavorite(coin.id)}
              >
                {favorites.includes(coin.id)
                  ? "★ Remove Favorite"
                  : "☆ Add Favorite"}
              </button>

              {/* Chart */}
              <ResponsiveContainer width="100%" height={100}>
                <LineChart
                  data={coin.sparkline_in_7d.price.map((p, i) => ({
                    time: i,
                    price: p,
                  }))}
                >
                  <Line
                    type="monotone"
                    dataKey="price"
                    stroke="#00cc99"
                    strokeWidth={2}
                    dot={false}
                  />
                  <XAxis hide />
                  <YAxis hide />
                  <Tooltip />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
