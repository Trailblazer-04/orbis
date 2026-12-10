"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  saveStorefrontListingAction,
  saveStorefrontSettingsAction,
} from "@/app/dashboard/storefront/actions";
import type {
  ShippingOptionRecord,
  StorefrontProductItem,
  StorefrontSettingsRecord,
} from "@/lib/validations/ecommerce";

type OnlineOrderRow = {
  id: string;
  orderNumber: string;
  customerName: string;
  totalAmount: number;
  paymentStatus: string;
  status: string;
  orderDate: string;
};

type StorefrontManagementProps = {
  canManage: boolean;
  hasSavedSettings: boolean;
  loadError: string | null;
  settings: StorefrontSettingsRecord;
  listings: StorefrontProductItem[];
  onlineOrders: OnlineOrderRow[];
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function StorefrontManagement({
  canManage,
  hasSavedSettings,
  loadError,
  settings,
  listings,
  onlineOrders,
}: StorefrontManagementProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [storeName, setStoreName] = useState(settings.storeName);
  const [storeSlug, setStoreSlug] = useState(settings.storeSlug);
  const [tagline, setTagline] = useState(settings.tagline ?? "");
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail ?? "");
  const [isPublished, setIsPublished] = useState(settings.isPublished);
  const [freeThreshold, setFreeThreshold] = useState(
    settings.freeShippingThreshold !== null
      ? String(settings.freeShippingThreshold)
      : "",
  );
  const [shippingOptions, setShippingOptions] = useState<ShippingOptionRecord[]>(
    settings.shippingOptions,
  );

  const [editingListing, setEditingListing] =
    useState<StorefrontProductItem | null>(null);
  const [lListed, setLListed] = useState(true);
  const [lFeatured, setLFeatured] = useState(false);
  const [lImageUrl, setLImageUrl] = useState("");
  const [lDescription, setLDescription] = useState("");

  const listedCount = listings.filter((l) => l.isActive && l.isListed).length;
  const featuredCount = listings.filter(
    (l) => l.isActive && l.isListed && l.isFeatured,
  ).length;

  function handleSaveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const formData = new FormData();
    formData.set("storeName", storeName);
    formData.set("storeSlug", storeSlug);
    formData.set("tagline", tagline);
    formData.set("supportEmail", supportEmail);
    formData.set("isPublished", String(isPublished));
    formData.set("freeShippingThreshold", freeThreshold);
    formData.set("shippingOptions", JSON.stringify(shippingOptions));

    startTransition(async () => {
      const result = await saveStorefrontSettingsAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setFeedback({
        type: "success",
        message: result.message ?? "Storefront settings saved.",
      });
      router.refresh();
    });
  }

  function openListingModal(item: StorefrontProductItem) {
    setFeedback(null);
    setEditingListing(item);
    setLListed(item.isListed);
    setLFeatured(item.isFeatured);
    setLImageUrl(item.imageUrl ?? "");
    setLDescription(item.storeDescription ?? "");
  }

  function handleSaveListing(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingListing) return;

    const formData = new FormData();
    formData.set("productId", editingListing.productId);
    formData.set("isListed", String(lListed));
    formData.set("isFeatured", String(lFeatured));
    formData.set("imageUrl", lImageUrl);
    formData.set("storeDescription", lDescription);

    startTransition(async () => {
      const result = await saveStorefrontListingAction(formData);
      if (!result.success) {
        setFeedback({ type: "error", message: result.message });
        return;
      }
      setEditingListing(null);
      setFeedback({
        type: "success",
        message: result.message ?? "Listing updated.",
      });
      router.refresh();
    });
  }

  return (
    <div className="settings-page">
      <div className="service-page-header">
        <div>
          <p className="eyebrow">E-Commerce Storefront</p>
          <h1 className="settings-title">Online Storefront & Checkout</h1>
          <p className="settings-subtitle">
            Publish your online store, customize product presentation, configure
            shipping rates, and accept validated customer checkouts.
          </p>
        </div>
        {hasSavedSettings && settings.isPublished ? (
          <Link
            className="customer-primary-button"
            href={`/store/${settings.storeSlug}`}
            target="_blank"
          >
            Open Live Storefront ↗
          </Link>
        ) : null}
      </div>

      {loadError ? (
        <div className="settings-alert settings-alert-error" role="alert">
          {loadError}
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`settings-alert ${
            feedback.type === "error"
              ? "settings-alert-error"
              : "settings-alert-success"
          }`}
          role="status"
        >
          {feedback.message}
        </div>
      ) : null}

      <section className="service-summary-strip" aria-label="Storefront summary">
        <article className="service-summary-card">
          <span>Store status</span>
          <strong>{settings.isPublished ? "Published" : "Draft"}</strong>
        </article>
        <article className="service-summary-card">
          <span>Listed products</span>
          <strong>
            {listedCount} ({featuredCount} featured)
          </strong>
        </article>
        <article className="service-summary-card">
          <span>Shipping options</span>
          <strong>{shippingOptions.length}</strong>
        </article>
        <article className="service-summary-card">
          <span>Storefront checkouts</span>
          <strong>{onlineOrders.length}</strong>
        </article>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Store Configuration & Shipping</h2>
            <p className="settings-card-subtitle">
              Public URL: <code>/store/{storeSlug}</code>
            </p>
          </div>
        </div>

        <form className="customer-form" onSubmit={handleSaveSettings}>
          <div className="customer-form-grid">
            <label className="form-field">
              <span>Store name</span>
              <input
                disabled={!canManage}
                onChange={(event) => setStoreName(event.target.value)}
                required
                type="text"
                value={storeName}
              />
            </label>
            <label className="form-field">
              <span>Store URL slug</span>
              <input
                disabled={!canManage}
                onChange={(event) => setStoreSlug(event.target.value)}
                required
                type="text"
                value={storeSlug}
              />
            </label>
            <label className="form-field">
              <span>Storefront status</span>
              <select
                disabled={!canManage}
                onChange={(event) =>
                  setIsPublished(event.target.value === "true")
                }
                value={String(isPublished)}
              >
                <option value="false">Draft (hidden)</option>
                <option value="true">Published (live checkout)</option>
              </select>
            </label>
          </div>

          <div className="customer-form-grid">
            <label className="form-field">
              <span>Tagline</span>
              <input
                disabled={!canManage}
                onChange={(event) => setTagline(event.target.value)}
                placeholder="Quality goods delivered to your door."
                type="text"
                value={tagline}
              />
            </label>
            <label className="form-field">
              <span>Support email</span>
              <input
                disabled={!canManage}
                onChange={(event) => setSupportEmail(event.target.value)}
                placeholder="support@yourstore.com"
                type="email"
                value={supportEmail}
              />
            </label>
            <label className="form-field">
              <span>Free shipping threshold (USD, optional)</span>
              <input
                disabled={!canManage}
                min={0}
                onChange={(event) => setFreeThreshold(event.target.value)}
                placeholder="e.g. 100"
                step="0.01"
                type="number"
                value={freeThreshold}
              />
            </label>
          </div>

          <div className="form-field">
            <span>Shipping options</span>
            {shippingOptions.map((opt, idx) => (
              <div className="customer-form-grid" key={opt.id}>
                <input
                  aria-label={`Shipping label ${idx + 1}`}
                  disabled={!canManage}
                  onChange={(event) =>
                    setShippingOptions((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, label: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Standard Shipping"
                  required
                  type="text"
                  value={opt.label}
                />
                <input
                  aria-label={`Shipping cost ${idx + 1}`}
                  disabled={!canManage}
                  min={0}
                  onChange={(event) =>
                    setShippingOptions((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, cost: Number(event.target.value) || 0 }
                          : row,
                      ),
                    )
                  }
                  required
                  step="0.01"
                  type="number"
                  value={opt.cost}
                />
                <input
                  aria-label={`Shipping ETA ${idx + 1}`}
                  disabled={!canManage}
                  onChange={(event) =>
                    setShippingOptions((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, eta: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="3-5 business days"
                  required
                  type="text"
                  value={opt.eta}
                />
                {canManage && shippingOptions.length > 1 ? (
                  <button
                    className="customer-secondary-button"
                    onClick={() =>
                      setShippingOptions((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                    type="button"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
            {canManage ? (
              <div>
                <button
                  className="customer-secondary-button"
                  onClick={() =>
                    setShippingOptions((prev) => [
                      ...prev,
                      {
                        id: `shipping-${Date.now()}`,
                        label: "",
                        cost: 0,
                        eta: "3-5 business days",
                      },
                    ])
                  }
                  type="button"
                >
                  + Add Shipping Option
                </button>
              </div>
            ) : null}
          </div>

          {canManage ? (
            <div className="customer-dialog-actions">
              <button
                className="customer-primary-button"
                disabled={isPending}
                type="submit"
              >
                {isPending ? "Saving..." : "Save Storefront Settings"}
              </button>
            </div>
          ) : null}
        </form>
      </section>

      <section className="customers-card">
        <div className="customers-card-header">
          <div>
            <h2>Product Presentation & Visibility</h2>
            <p className="settings-card-subtitle">
              Control which catalog products appear online and customize store
              descriptions.
            </p>
          </div>
        </div>

        {listings.length === 0 ? (
          <div className="empty-state">
            <p>Add products in Products to display them in your online store.</p>
          </div>
        ) : (
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Visibility</th>
                  <th className="team-actions-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {listings.map((item) => (
                  <tr key={item.productId}>
                    <td>
                      <strong>{item.name}</strong>
                      <div className="table-subtext">
                        {item.sku} · {item.category}
                      </div>
                    </td>
                    <td>{formatCurrency(item.sellingPrice)}</td>
                    <td>{item.availableStock}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          item.isActive && item.isListed
                            ? "status-badge-success"
                            : "status-badge-neutral"
                        }`}
                      >
                        {!item.isActive
                          ? "Inactive SKU"
                          : item.isFeatured
                            ? "Featured"
                            : item.isListed
                              ? "Listed"
                              : "Hidden"}
                      </span>
                    </td>
                    <td className="team-actions-col">
                      {canManage ? (
                        <button
                          className="customer-secondary-button"
                          onClick={() => openListingModal(item)}
                          type="button"
                        >
                          Customize
                        </button>
                      ) : (
                        <span className="table-subtext">View only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {onlineOrders.length > 0 ? (
        <section className="customers-card">
          <div className="customers-card-header">
            <div>
              <h2>Recent Storefront Checkouts</h2>
              <p className="settings-card-subtitle">
                Orders placed through the public storefront automatically create
                fulfillment records and deduct stock.
              </p>
            </div>
          </div>
          <div className="team-table-wrap">
            <table className="team-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Customer</th>
                  <th>Total</th>
                  <th>Payment</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {onlineOrders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <strong>{o.orderNumber}</strong>
                      <div className="table-subtext">{o.orderDate}</div>
                    </td>
                    <td>{o.customerName}</td>
                    <td>{formatCurrency(o.totalAmount)}</td>
                    <td>{o.paymentStatus}</td>
                    <td>{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {editingListing ? (
        <div aria-modal="true" className="customer-modal-backdrop" role="dialog">
          <div className="customer-dialog">
            <div className="customer-dialog-header">
              <div>
                <h2>Customize Listing · {editingListing.name}</h2>
                <p className="settings-card-subtitle">
                  {editingListing.sku} ·{" "}
                  {formatCurrency(editingListing.sellingPrice)}
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="customer-close-button"
                onClick={() => setEditingListing(null)}
                type="button"
              >
                ×
              </button>
            </div>

            <form className="customer-form" onSubmit={handleSaveListing}>
              <div className="customer-form-grid">
                <label className="form-field">
                  <span>Storefront visibility</span>
                  <select
                    onChange={(event) =>
                      setLListed(event.target.value === "true")
                    }
                    value={String(lListed)}
                  >
                    <option value="true">Listed online</option>
                    <option value="false">Hidden from storefront</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Featured product</span>
                  <select
                    onChange={(event) =>
                      setLFeatured(event.target.value === "true")
                    }
                    value={String(lFeatured)}
                  >
                    <option value="false">Standard listing</option>
                    <option value="true">Featured on storefront</option>
                  </select>
                </label>
              </div>

              <label className="form-field">
                <span>Product image URL (optional)</span>
                <input
                  onChange={(event) => setLImageUrl(event.target.value)}
                  placeholder="https://..."
                  type="url"
                  value={lImageUrl}
                />
              </label>

              <label className="form-field">
                <span>Storefront description</span>
                <textarea
                  onChange={(event) => setLDescription(event.target.value)}
                  placeholder="Highlight features, materials, sizing..."
                  rows={3}
                  value={lDescription}
                />
              </label>

              <div className="customer-dialog-actions">
                <button
                  className="customer-secondary-button"
                  disabled={isPending}
                  onClick={() => setEditingListing(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="customer-primary-button"
                  disabled={isPending}
                  type="submit"
                >
                  {isPending ? "Saving..." : "Save Listing"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
