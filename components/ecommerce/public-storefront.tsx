"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  completeSandboxPaymentAction,
  placeStorefrontOrderAction,
  recordRazorpayFailureAction,
  verifyRazorpayCheckoutAction,
  type RazorpayCheckoutPayload,
} from "@/app/store/[slug]/actions";
import type {
  StorefrontProductItem,
  StorefrontSettingsRecord,
} from "@/lib/validations/ecommerce";

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      order_id: string;
      prefill?: { name?: string; email?: string; contact?: string };
      config?: {
        display?: {
          blocks?: Record<
            string,
            {
              name: string;
              instruments: Array<{
                method: string;
                flows?: string[];
              }>;
            }
          >;
          sequence?: string[];
          preferences?: {
            show_default_blocks?: boolean;
          };
        };
      };
      handler: (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => void;
      modal?: { ondismiss?: () => void };
    }) => {
      on: (
        event: string,
        handler: (response: {
          error?: { description?: string; metadata?: { payment_id?: string } };
        }) => void,
      ) => void;
      open: () => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

type PublicStorefrontProps = {
  initialBanner?: string | null;
  settings: StorefrontSettingsRecord;
  products: StorefrontProductItem[];
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function PublicStorefront({
  initialBanner = null,
  settings,
  products,
}: PublicStorefrontProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`,
  );

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [selectedShippingId, setSelectedShippingId] = useState(
    settings.shippingOptions[0]?.id ?? "standard",
  );
  const [paymentMode, setPaymentMode] = useState<
    "pay_now" | "cash_on_delivery"
  >("pay_now");
  const [errorMessage, setErrorMessage] = useState("");
  const [confirmation, setConfirmation] = useState<{
    orderNumber: string;
    totalAmount: number;
    paymentStatus: string;
  } | null>(null);
  const [sandboxChallenge, setSandboxChallenge] = useState<{
    businessId: string;
    transactionId: string;
    transactionNumber: string;
    orderNumber: string;
    totalAmount: number;
  } | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) {
        return false;
      }
      if (!query) return true;
      return (
        p.name.toLowerCase().includes(query) ||
        p.sku.toLowerCase().includes(query) ||
        (p.storeDescription?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [categoryFilter, products, searchQuery]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.productId, p])),
    [products],
  );

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => {
        const product = productById.get(productId);
        return product ? { product, quantity } : null;
      })
      .filter(
        (entry): entry is { product: StorefrontProductItem; quantity: number } =>
          entry !== null,
      );
  }, [cart, productById]);

  const subtotal = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) => sum + item.product.sellingPrice * item.quantity,
        0,
      ),
    [cartItems],
  );

  const selectedShipping =
    settings.shippingOptions.find((o) => o.id === selectedShippingId) ??
    settings.shippingOptions[0];

  const qualifiesFreeShipping =
    settings.freeShippingThreshold !== null &&
    subtotal >= settings.freeShippingThreshold;
  const shippingCost = qualifiesFreeShipping
    ? 0
    : (selectedShipping?.cost ?? 0);
  const grandTotal = subtotal + shippingCost;

  function addToCart(product: StorefrontProductItem) {
    setConfirmation(null);
    setErrorMessage("");
    setCart((prev) => {
      const current = prev[product.productId] ?? 0;
      if (current >= product.availableStock) {
        return prev;
      }
      return { ...prev, [product.productId]: current + 1 };
    });
  }

  function updateQty(productId: string, nextQty: number, maxStock: number) {
    setErrorMessage("");
    if (nextQty <= 0) {
      setCart((prev) => {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      });
      return;
    }
    setCart((prev) => ({
      ...prev,
      [productId]: Math.min(nextQty, maxStock),
    }));
  }

  function handleCheckout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    setErrorMessage("");

    startTransition(async () => {
      const result = await placeStorefrontOrderAction({
        storeSlug: settings.storeSlug,
        idempotencyKey,
        customerName,
        customerEmail,
        customerPhone,
        shippingAddress,
        shippingMethod: selectedShipping?.label ?? "Standard Shipping",
        shippingCost,
        paymentMode,
        items: cartItems.map((item) => ({
          productId: item.product.productId,
          quantity: item.quantity,
        })),
      });

      if (!result.success) {
        setErrorMessage(result.message);
        return;
      }

      if (result.razorpayCheckout) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          setErrorMessage(
            "Unable to load Razorpay Checkout. Please try again.",
          );
          return;
        }
        openRazorpayModal(result.razorpayCheckout);
        setCart({});
        return;
      }

      if (
        result.requiresSandboxVerification &&
        result.businessId &&
        result.transactionId
      ) {
        setSandboxChallenge({
          businessId: result.businessId,
          transactionId: result.transactionId,
          transactionNumber: result.transactionNumber ?? "TXN",
          orderNumber: result.orderNumber,
          totalAmount: result.totalAmount,
        });
        setCart({});
        return;
      }

      setConfirmation({
        orderNumber: result.orderNumber,
        totalAmount: result.totalAmount,
        paymentStatus: result.paymentStatus,
      });
      setCart({});
      setIdempotencyKey(
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      );
      router.refresh();
    });
  }

  function openRazorpayModal(payload: RazorpayCheckoutPayload) {
    if (!window.Razorpay) return;
    const isTestMode = payload.keyId.startsWith("rzp_test_");
    const rzp = new window.Razorpay({
      key: payload.keyId,
      amount: payload.amountSubunits,
      currency: payload.currency,
      name: settings.storeName,
      description: `Order ${payload.orderNumber} (${payload.transactionNumber})`,
      order_id: payload.razorpayOrderId,
      prefill: {
        name: customerName,
        email: customerEmail,
        contact: customerPhone,
      },
      ...(isTestMode
        ? {
            config: {
              display: {
                blocks: {
                  upi_test: {
                    name: "UPI (Test VPA & QR)",
                    instruments: [
                      {
                        method: "upi",
                        flows: ["collect", "qr", "intent"],
                      },
                    ],
                  },
                },
                sequence: ["block.upi_test"],
                preferences: {
                  show_default_blocks: true,
                },
              },
            },
          }
        : {}),
      handler: (response) => {
        startTransition(async () => {
          const verified = await verifyRazorpayCheckoutAction({
            storeSlug: settings.storeSlug,
            businessId: payload.businessId,
            transactionId: payload.transactionId,
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });
          if (!verified.success) {
            setErrorMessage(verified.message);
            return;
          }
          setConfirmation({
            orderNumber: payload.orderNumber,
            totalAmount: payload.totalAmount,
            paymentStatus: "paid",
          });
          setIdempotencyKey(
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random()}`,
          );
          router.refresh();
        });
      },
      modal: {
        ondismiss: () => {
          setErrorMessage(
            `Checkout closed for ${payload.orderNumber}. Order remains pending until paid.`,
          );
        },
      },
    });

    rzp.on("payment.failed", (failure) => {
      void recordRazorpayFailureAction({
        storeSlug: settings.storeSlug,
        businessId: payload.businessId,
        transactionId: payload.transactionId,
        razorpayPaymentId: failure.error?.metadata?.payment_id,
        reason: failure.error?.description ?? "Payment failed in Razorpay.",
      });
      setErrorMessage(
        failure.error?.description ??
          `Payment failed for ${payload.orderNumber}.`,
      );
    });

    rzp.open();
  }

  function handleSandboxOutcome(outcome: "succeeded" | "failed") {
    if (!sandboxChallenge || isPending) return;
    setErrorMessage("");
    startTransition(async () => {
      const res = await completeSandboxPaymentAction({
        storeSlug: settings.storeSlug,
        businessId: sandboxChallenge.businessId,
        transactionId: sandboxChallenge.transactionId,
        outcome,
      });
      if (!res.success) {
        setErrorMessage(res.message);
        return;
      }
      if (outcome === "succeeded") {
        setConfirmation({
          orderNumber: sandboxChallenge.orderNumber,
          totalAmount: sandboxChallenge.totalAmount,
          paymentStatus: "paid",
        });
      } else {
        setErrorMessage(
          `Sandbox payment failed for ${sandboxChallenge.orderNumber}. Order remains unpaid.`,
        );
      }
      setSandboxChallenge(null);
      setIdempotencyKey(
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`,
      );
      router.refresh();
    });
  }

  return (
    <main
      style={{
        maxWidth: "1180px",
        margin: "0 auto",
        padding: "2rem 1.25rem 4rem",
        display: "grid",
        gap: "1.5rem",
      }}
    >
      <header className="customers-card" style={{ padding: "1.5rem" }}>
        <div className="service-page-header" style={{ marginBottom: 0 }}>
          <div>
            <p className="eyebrow">Online Storefront</p>
            <h1 className="settings-title">{settings.storeName}</h1>
            {settings.tagline ? (
              <p className="settings-subtitle">{settings.tagline}</p>
            ) : null}
          </div>
          <div style={{ textAlign: "right" }}>
            {settings.freeShippingThreshold !== null ? (
              <span className="status-badge status-badge-success">
                Free shipping over{" "}
                {formatCurrency(settings.freeShippingThreshold)}
              </span>
            ) : null}
            {settings.supportEmail ? (
              <div className="table-subtext" style={{ marginTop: "0.35rem" }}>
                Support: {settings.supportEmail}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {initialBanner && !confirmation ? (
        <div className="settings-alert settings-alert-success" role="status">
          {initialBanner}
        </div>
      ) : null}

      {sandboxChallenge ? (
        <section className="customers-card" role="region" aria-label="Sandbox Payment Verification">
          <div className="customers-card-header">
            <div>
              <h2>Sandbox Payment Verification · {sandboxChallenge.orderNumber}</h2>
              <p className="settings-card-subtitle">
                Transaction {sandboxChallenge.transactionNumber} · Amount:{" "}
                {formatCurrency(sandboxChallenge.totalAmount)}
              </p>
            </div>
          </div>
          <div className="customers-filters">
            <button
              className="customer-primary-button"
              disabled={isPending}
              onClick={() => handleSandboxOutcome("succeeded")}
              type="button"
            >
              {isPending ? "Verifying..." : "Authorize Test Payment (Success)"}
            </button>
            <button
              className="customer-danger-button"
              disabled={isPending}
              onClick={() => handleSandboxOutcome("failed")}
              type="button"
            >
              Simulate Declined Card (Failure)
            </button>
          </div>
        </section>
      ) : null}

      {confirmation ? (
        <div className="settings-alert settings-alert-success" role="status">
          <strong>Order {confirmation.orderNumber} confirmed!</strong> Total:{" "}
          {formatCurrency(confirmation.totalAmount)} ({confirmation.paymentStatus}
          ). Thank you for shopping with {settings.storeName}.
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 2fr) minmax(300px, 1fr)",
          gap: "1.5rem",
          alignItems: "start",
        }}
      >
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Catalog</h2>
              <p className="settings-card-subtitle">
                {filteredProducts.length} available product
                {filteredProducts.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="customers-filters">
              <input
                aria-label="Search products"
                className="customer-search-input"
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search products..."
                type="search"
                value={searchQuery}
              />
              <select
                aria-label="Filter by category"
                className="customer-filter-select"
                onChange={(event) => setCategoryFilter(event.target.value)}
                value={categoryFilter}
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="empty-state">
              <p>No products match your search.</p>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                gap: "1rem",
              }}
            >
              {filteredProducts.map((product) => {
                const inCart = cart[product.productId] ?? 0;
                const outOfStock = product.availableStock <= 0;
                return (
                  <article
                    className="service-summary-card"
                    key={product.productId}
                    style={{
                      display: "grid",
                      gap: "0.55rem",
                      padding: "1rem",
                      alignContent: "space-between",
                    }}
                  >
                    <div style={{ display: "grid", gap: "0.4rem" }}>
                      {product.imageUrl ? (
                        <img
                          alt={product.name}
                          src={product.imageUrl}
                          style={{
                            width: "100%",
                            height: "140px",
                            objectFit: "cover",
                            borderRadius: "8px",
                          }}
                        />
                      ) : null}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "0.4rem",
                          alignItems: "center",
                        }}
                      >
                        <span className="table-subtext">{product.category}</span>
                        {product.isFeatured ? (
                          <span className="status-badge status-badge-success">
                            Featured
                          </span>
                        ) : null}
                      </div>
                      <strong>{product.name}</strong>
                      {product.storeDescription ? (
                        <p className="table-subtext" style={{ margin: 0 }}>
                          {product.storeDescription}
                        </p>
                      ) : null}
                    </div>

                    <div style={{ display: "grid", gap: "0.5rem" }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <strong>{formatCurrency(product.sellingPrice)}</strong>
                        <span className="table-subtext">
                          {outOfStock
                            ? "Out of stock"
                            : `${product.availableStock} left`}
                        </span>
                      </div>
                      <button
                        className="customer-primary-button"
                        disabled={
                          outOfStock || inCart >= product.availableStock
                        }
                        onClick={() => addToCart(product)}
                        type="button"
                      >
                        {outOfStock
                          ? "Sold Out"
                          : inCart > 0
                            ? `In Cart (${inCart})`
                            : "Add to Cart"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Shopping Cart & Checkout</h2>
              <p className="settings-card-subtitle">
                {cartItems.length} item{cartItems.length === 1 ? "" : "s"} in
                cart
              </p>
            </div>
          </div>

          {errorMessage ? (
            <div
              className="settings-alert settings-alert-error"
              role="alert"
              style={{ marginBottom: "1rem" }}
            >
              {errorMessage}
            </div>
          ) : null}

          {cartItems.length === 0 ? (
            <div className="empty-state">
              <p>Add products from the catalog to start checkout.</p>
            </div>
          ) : (
            <form className="customer-form" onSubmit={handleCheckout}>
              <div style={{ display: "grid", gap: "0.65rem" }}>
                {cartItems.map(({ product, quantity }) => (
                  <div
                    key={product.productId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                      borderBottom: "1px solid rgba(255,255,255,0.08)",
                      paddingBottom: "0.5rem",
                    }}
                  >
                    <div>
                      <strong>{product.name}</strong>
                      <div className="table-subtext">
                        {formatCurrency(product.sellingPrice)} each
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.35rem",
                      }}
                    >
                      <button
                        className="customer-secondary-button"
                        onClick={() =>
                          updateQty(
                            product.productId,
                            quantity - 1,
                            product.availableStock,
                          )
                        }
                        type="button"
                      >
                        −
                      </button>
                      <span>{quantity}</span>
                      <button
                        className="customer-secondary-button"
                        disabled={quantity >= product.availableStock}
                        onClick={() =>
                          updateQty(
                            product.productId,
                            quantity + 1,
                            product.availableStock,
                          )
                        }
                        type="button"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <label className="form-field">
                <span>Full name</span>
                <input
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Alex Morgan"
                  required
                  type="text"
                  value={customerName}
                />
              </label>

              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Email</span>
                  <input
                    onChange={(event) => setCustomerEmail(event.target.value)}
                    placeholder="alex@example.com"
                    required
                    type="email"
                    value={customerEmail}
                  />
                </label>
                <label className="form-field">
                  <span>Phone</span>
                  <input
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    placeholder="+1 555-0199"
                    type="text"
                    value={customerPhone}
                  />
                </label>
              </div>

              <label className="form-field">
                <span>Shipping address</span>
                <textarea
                  onChange={(event) => setShippingAddress(event.target.value)}
                  placeholder="123 Main St, Apt 4B, New York, NY 10001"
                  required
                  rows={2}
                  value={shippingAddress}
                />
              </label>

              <label className="form-field">
                <span>Shipping option</span>
                <select
                  onChange={(event) =>
                    setSelectedShippingId(event.target.value)
                  }
                  value={selectedShippingId}
                >
                  {settings.shippingOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.eta}) —{" "}
                      {qualifiesFreeShipping
                        ? "Free"
                        : formatCurrency(opt.cost)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Payment method</span>
                <select
                  onChange={(event) =>
                    setPaymentMode(
                      event.target.value as "pay_now" | "cash_on_delivery",
                    )
                  }
                  value={paymentMode}
                >
                  <option value="pay_now">Pay Now (Instant Confirmation)</option>
                  <option value="cash_on_delivery">Cash on Delivery</option>
                </select>
              </label>

              <div
                style={{
                  display: "grid",
                  gap: "0.25rem",
                  fontSize: "0.9rem",
                  paddingTop: "0.25rem",
                }}
              >
                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span>Shipping</span>
                  <span>
                    {shippingCost === 0
                      ? "Free"
                      : formatCurrency(shippingCost)}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontWeight: 700,
                    fontSize: "1rem",
                  }}
                >
                  <span>Total</span>
                  <span>{formatCurrency(grandTotal)}</span>
                </div>
              </div>

              <button
                className="customer-primary-button"
                disabled={isPending}
                type="submit"
              >
                {isPending ? "Placing Order..." : "Place Order"}
              </button>
            </form>
          )}
        </aside>
      </div>
    </main>
  );
}
