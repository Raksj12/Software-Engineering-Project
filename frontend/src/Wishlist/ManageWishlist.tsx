import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

type Book = {
  id: number;
  title: string;
  author: string;
  status: string;
  stock: number;
  price: string;
  imagePath: string | null;
};

function ManageWishlist() {
  const [wishlist, setWishlist] = useState<Book[]>([]);
  const [removeMessage, setRemoveMessage] = useState("");
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [dontAskAgain, setDontAskAgain] = useState(false);

  // Load the logged in buyer's saved wishlist
  useEffect(() => {
    const token = sessionStorage.getItem("authToken");

    if (!token) return;

    async function loadWishlist() {
      try {
        const response = await fetch("http://localhost:3000/api/wishlist", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          setRemoveMessage("Could not load wishlist.");
          return;
        }

        const data = await response.json();
        setWishlist(data);
      } catch {
        setRemoveMessage("Could not load wishlist.");
      }
    }

    loadWishlist();
  }, []);

  // Add a saved book to the cart
  async function addToCart(book: Book) {
    const token = sessionStorage.getItem("authToken");

    if (!token) {
      setRemoveMessage("Please log in first.");
      return;
    }

    try {
      const response = await fetch("http://localhost:3000/api/cart", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productId: Number(book.id),
          quantity: 1,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setRemoveMessage(data.error || "Could not add book to cart.");
        return;
      }

      setRemoveMessage(`${book.title} was added to your cart.`);
      window.dispatchEvent(new Event("cart-changed"));
    } catch {
      setRemoveMessage("Could not connect to the server.");
    }
  }

  // Remove a book from the wishlist
  async function removeFromWishlist(book: Book) {
    const token = sessionStorage.getItem("authToken");

    if (!token) {
      setRemoveMessage("Please log in first.");
      return;
    }

    try {
      const response = await fetch(`http://localhost:3000/api/wishlist/${book.id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        setRemoveMessage(data.error || "Could not remove book.");
        return;
      }

      setWishlist((previous) => previous.filter((item) => item.id !== book.id));
      setRemoveMessage(`${book.title} was removed from your wishlist.`);
    } catch {
      setRemoveMessage("Could not connect to the server.");
    }
  }

  return (
    <main className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Saved for later</p>
          <h1>My Wishlist</h1>
          <p className="muted">Add books from their detail page, then find them here.</p>
        </div>
        <span className="pill">{wishlist.length} {wishlist.length === 1 ? "book" : "books"}</span>
      </div>

      {removeMessage && <p className="status-message" role="status">{removeMessage}</p>}

      {wishlist.length === 0 ? (
        <p>
          Your wishlist is empty. <Link to="/buyer">Browse books</Link> and open one to add it.
        </p>
      ) : (
      <div className="wishlist-grid">
        {wishlist.map((book) => (
          <div className="wishlist-card" key={book.id}>
          <div className="wishlist-cover">
            {book.imagePath && (
              <img
                src={`http://localhost:3000${book.imagePath}`}
                alt={`Cover of ${book.title}`}
              />
            )}

            <button
              className="wishlist-heart"
              type="button"
              onClick={() => {
                if (localStorage.getItem("skipWishlistConfirmation") === "true") {
                  removeFromWishlist(book);
                } else {
                  setDontAskAgain(false);
                  setSelectedBook(book);
                }
              }}
              aria-label={`Remove ${book.title} from wishlist`}
              title="Remove from wishlist"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="#dc3545"
                stroke="#dc3545"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>
          </div>
            <h3>
              {book.status === "approved" ? <Link to={`/buyer/books/${book.id}`}>{book.title}</Link> : book.title}
            </h3>
            <p className="muted">by {book.author}</p>
            <p className="price">${Number(book.price).toFixed(2)}</p>
            {book.status === "approved" && book.stock > 0 && (
              <p className="muted">{book.stock} copies in stock</p>
            )}

            {(book.status !== "approved" || book.stock <= 0) && (
              <p>This book is currently unavailable.</p>
            )}
            <button
              type="button"
              disabled={book.status !== "approved" || book.stock <= 0}
              onClick={() => addToCart(book)}
            >
              Add to Cart
            </button>
          </div>
        ))}
      </div>
    )}
    {selectedBook && (
      <div className="wishlist-overlay">
        <div className="wishlist-popup" role="dialog" aria-modal="true">
          <h2>Remove from wishlist?</h2>

          <p>
            Are you sure you want to remove "{selectedBook.title}" from your wishlist?
          </p>

          <label className="wishlist-checkbox">
            <input
              type="checkbox"
              checked={dontAskAgain}
              onChange={(event) => setDontAskAgain(event.target.checked)}
            />
            Don't ask me again
          </label>

          <div className="wishlist-popup-actions">
            <button
              className="secondary"
              type="button"
              onClick={() => setSelectedBook(null)}
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={() => {
                if (dontAskAgain) {
                  localStorage.setItem("skipWishlistConfirmation", "true");
                }

                removeFromWishlist(selectedBook);
                setSelectedBook(null);
              }}
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    )}
    </main>
  );
}

export default ManageWishlist;