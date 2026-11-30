import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

type Order = {
  id: number;
  status: string;
  totalAmount: string;
  shippingAddress: string;
  createdAt: string;
  refundDeadline: string;
  items: { title: string; quantity: number; unitPrice: string }[];
  refundStatus?: string | null;
  cardBrand?: string | null;
  cardLast4?: string | null;
};
type BuyerAccount = { storeCredit: string };

function OrderHistory() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [reason, setReason] = useState<Record<number, string>>({});
  const [refundMethod, setRefundMethod] = useState<Record<number, "original_payment" | "store_credit">>({});
  const [address, setAddress] = useState<Record<number, string>>({});
  const [message, setMessage] = useState("Loading...");
  const [storeCredit, setStoreCredit] = useState("0.00");
  const [currentTime, setCurrentTime] = useState<number | null>(null);
  const token = sessionStorage.getItem("authToken");

  async function loadOrders() {
    const response = await fetch("http://localhost:3000/api/orders", { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load orders.");
    setOrders(data.orders);
    setMessage("");
  }

  useEffect(() => {
    // The request synchronizes this component with the server-side order history.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadOrders().catch((error) => setMessage(error instanceof Error ? error.message : "Could not load orders."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let intervalId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      const updateCurrentTime = () => setCurrentTime(Date.now());
      updateCurrentTime();
      intervalId = window.setInterval(updateCurrentTime, 60_000);
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    fetch("http://localhost:3000/api/buyer/account", { headers: { Authorization: "Bearer " + (token || "") } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load store credit.");
        setStoreCredit((data.user as BuyerAccount).storeCredit);
      })
      .catch(() => setMessage("Could not load your store-credit balance."));
  }, [token]);

  async function requestRefund(orderId: number) {
    const response = await fetch(`http://localhost:3000/api/orders/${orderId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: reason[orderId] || "", refundMethod: refundMethod[orderId] || "original_payment" }),
    });
    const data = await response.json();
    setMessage(data.message || data.error || "Refund request submitted.");
    if (response.ok) await loadOrders();
  }

  async function editOrder(orderId: number) {
    const response = await fetch(`http://localhost:3000/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + (sessionStorage.getItem("authToken") || "") },
      body: JSON.stringify({ shippingAddress: address[orderId] || "" }),
    });
    const data = await response.json();
    setMessage(data.message || data.error || "Could not edit order.");
    if (response.ok) await loadOrders();
  }

  const filteredOrders = orders
    .filter((order) => {
      const query = search.trim().toLowerCase();

      const matchesSearch =
        String(order.id).includes(query.replace(/^#/, "")) ||
        order.items.some((item) =>
          item.title.toLowerCase().includes(query)
        );

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "refunds" &&
          !!order.refundStatus &&
          order.refundStatus !== "none");

      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => {
      const difference =
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

      return sortOrder === "newest" ? difference : -difference;
    });

  return (
    <main className="page">
      <div className="page-heading"><div><p className="eyebrow">Your BookHaven journey</p><h2>Order history</h2></div></div>
      <section className="panel form-card">
        <h3>Available store credit: ${Number(storeCredit).toFixed(2)}</h3>
        <p className="muted">For each eligible order, choose whether your refund should go to the original payment method or BookHaven store credit.</p>
      </section>
      {message && <p className="status-message">{message}</p>}
      {orders.length === 0 && !message.includes("Loading") && <div className="panel form-card"><h3>No orders yet.</h3><p className="muted">Your next favorite book is waiting in the collection.</p><Link className="button" to="/buyer">Browse books</Link></div>}

      <div className="order-filters">
        <input
          type="search"
          placeholder="Search by book title or order number"
          aria-label="Search orders"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <div className="order-filter-options">
          <label>
            View
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All orders</option>
              <option value="refunds">Refund requests</option>
            </select>
          </label>

          <label>
            Sort by
            <select
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
        </div>

        <p className="muted">
          Showing {filteredOrders.length} of {orders.length} orders
        </p>
      </div>
      {orders.length > 0 && filteredOrders.length === 0 && (
        <div className="panel form-card">
          <h3>No matching orders</h3>
          <p className="muted">
            Try a different search or change your filters.
          </p>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
              setSortOrder("newest");
            }}
          >
            Clear Filters
          </button>
        </div>
      )}
      <div className="stack">
      {filteredOrders.map((order) => (
        <article className="order-card form-card" key={order.id}>
          <div className="page-heading"><div><h3>Order #{order.id}</h3><p className="muted">Placed {new Date(order.createdAt).toLocaleString()}</p></div><span className="pill">{order.status}</span></div>
          <p className="price">${Number(order.totalAmount).toFixed(2)}</p>
          <p className="muted">Shipping to: {order.shippingAddress}</p>
          {order.cardLast4 && <p className="muted">Paid with {order.cardBrand || "card"} ending in {order.cardLast4}</p>}
          <ul>{order.items.map((item) => <li key={item.title}>{item.quantity} x {item.title} (${Number(item.unitPrice).toFixed(2)})</li>)}</ul>
          {(!order.refundStatus || order.refundStatus === "none") && !["cancelled", "refunded"].includes(order.status) && (
          <div className="order-refund">
            <h3>Refund</h3>
            <p className="muted">
              {currentTime === null
                ? "Checking refund window..."
                : new Date(order.refundDeadline).getTime() <= currentTime
                  ? "The refund window for this order has closed."
                  : `Refund by: ${new Date(order.refundDeadline).toLocaleString()}`}
            </p>

            <label htmlFor={`refund-reason-${order.id}`}>
              Reason (required)
            </label>

            <input
              id={`refund-reason-${order.id}`}
              placeholder="e.g. Book arrived damaged"
              value={reason[order.id] || ""}
              onChange={(event) => setReason({ ...reason, [order.id]: event.target.value })}
            />
            <label htmlFor={`refund-method-${order.id}`}>
              Refund method
            </label>

            <select
              id={`refund-method-${order.id}`}
              aria-label={`Refund destination for order ${order.id}`}
              value={refundMethod[order.id] || "original_payment"}
              onChange={(event) => setRefundMethod({ ...refundMethod, [order.id]: event.target.value as "original_payment" | "store_credit" })}
            >
              <option value="original_payment">Original payment method</option>
              <option value="store_credit">Refund as BookHaven store credit</option>
            </select>
            <button
              type="button"
              disabled={
                !reason[order.id]?.trim() ||
                currentTime === null ||
                new Date(order.refundDeadline).getTime() <= currentTime
              }
              onClick={() => requestRefund(order.id)}
            >
              Request Refund
            </button>
          </div>
          )}
          {order.status === "paid" && (!order.refundStatus || order.refundStatus === "none") && (
            <div className="order-edit">
              <h3>Edit shipping address</h3>
              
              <input
                placeholder="Edit shipping address"
                value={address[order.id] ?? order.shippingAddress}
                onChange={(event) => setAddress({ ...address, [order.id]: event.target.value })}
              />
              <button
                type="button"
                disabled={
                  !address[order.id]?.trim() ||
                  address[order.id]?.trim() === order.shippingAddress.trim()
                }
                onClick={() => editOrder(order.id)}
              >
                Save Shipping Address
              </button>
            </div>
          )}
          {order.refundStatus && order.refundStatus !== "none" && (
            <p>
              {order.refundStatus === "requested"
                ? "Refund pending approval"
                : `Refund status: ${order.refundStatus}`}
            </p>
          )}
        </article>
      ))}
      </div>
    </main>
  );
}

export default OrderHistory;
