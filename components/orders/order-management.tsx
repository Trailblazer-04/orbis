"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  changeOrderStatus,
  saveOrder,
} from "@/app/dashboard/orders/actions";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import { KitchenManagement } from "@/components/restaurant/kitchen-management";
import type {
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
} from "@/lib/validations/order";
import type {
  KitchenTicketRecord,
  RestaurantServiceType,
} from "@/lib/validations/restaurant";

const serviceTypeLabels: Record<RestaurantServiceType, string> = {
  dine_in: "Dine-In",
  takeaway: "Takeaway",
  delivery: "Delivery",
};

type CustomerOption = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

type ProductOption = {
  id: string;
  name: string;
  sku: string;
  selling_price: number;
  available_stock: number;
  is_active: boolean;
};

export type OrderOperationsSummary = {
  shipment?: {
    carrier: string;
    trackingNumber: string | null;
    shippingMethod: string;
    status: string;
  };
  payment?: {
    transactionNumber: string;
    provider: string;
    providerReference: string | null;
    status: string;
    refundedAmount: number;
  };
  returns: {
    returnNumber: string;
    status: string;
    refundAmount: number;
  }[];
};

type OrderLineInput = { productId: string; quantity: number };
type OrderDialog =
  | { mode: "create" }
  | { mode: "view" | "edit" | "manage"; order: Order }
  | null;

type StatusFilter = OrderStatus | "all";
type PaymentFilter = PaymentStatus | "all";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "INR",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const statusLabels: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const paymentLabels: Record<PaymentStatus, string> = {
  paid: "Paid",
  unpaid: "Unpaid",
  partially_paid: "Partially paid",
};

const nextStatuses: Record<OrderStatus, OrderStatus[]> = {
  pending: ["pending", "confirmed", "cancelled"],
  confirmed: ["confirmed", "processing", "cancelled"],
  processing: ["processing", "shipped", "cancelled"],
  shipped: ["shipped", "delivered"],
  delivered: ["delivered"],
  cancelled: ["cancelled"],
};

function localDateValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function displayDate(value: string) {
  return dateFormatter.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

function getPaymentStatus(amountPaid: number, total: number): PaymentStatus {
  if (total === 0 || amountPaid >= total) return "paid";
  if (amountPaid <= 0) return "unpaid";
  return "partially_paid";
}

function getActionError(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`order-status-badge order-status-${status}`}>
      <span aria-hidden="true" />
      {statusLabels[status]}
    </span>
  );
}

function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={`order-payment-badge order-payment-${status}`}>
      {paymentLabels[status]}
    </span>
  );
}

function Modal({
  title,
  onClose,
  children,
  className = "",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className="order-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-label={title}
        aria-modal="true"
        className={`order-modal ${className}`}
        role="dialog"
      >
        <div className="order-modal-heading">
          <div>
            <p className="overview-eyebrow">ORDER MANAGEMENT</p>
            <h2>{title}</h2>
          </div>
          <button
            aria-label="Close dialog"
            className="order-modal-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: string;
  tone: string;
  icon: "orders" | "overview" | "customers";
}) {
  return (
    <article className={`order-summary-card order-summary-${tone}`}>
      <div className="order-summary-icon">
        <DashboardIcon name={icon} />
      </div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

export function OrderManagement({
  orders: initialOrders,
  items: initialItems,
  customers,
  products,
  canManage,
  loadError,
  enabledServiceTypes,
  orderOperationsByOrderId,
  isRestaurantBusiness = false,
  kitchenTickets = [],
  kitchenLoadError = null,
  staffNames = [],
  initialTab = "orders",
}: {
  orders: Order[];
  items: OrderItem[];
  customers: CustomerOption[];
  products: ProductOption[];
  canManage: boolean;
  loadError: string | null;
  enabledServiceTypes?: RestaurantServiceType[];
  orderOperationsByOrderId?: Record<string, OrderOperationsSummary>;
  isRestaurantBusiness?: boolean;
  kitchenTickets?: KitchenTicketRecord[];
  kitchenLoadError?: string | null;
  staffNames?: string[];
  initialTab?: "orders" | "kitchen";
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [items, setItems] = useState(initialItems);
  const [activeTab, setActiveTab] = useState<"orders" | "kitchen">(initialTab);
  const [dialog, setDialog] = useState<OrderDialog>(null);
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => setOrders(initialOrders), [initialOrders]);
  useEffect(() => setItems(initialItems), [initialItems]);

  useEffect(() => {
    if (!dialog) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDialog(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialog]);

  const itemsByOrder = useMemo(() => {
    const grouped = new Map<string, OrderItem[]>();
    for (const item of items) {
      const current = grouped.get(item.order_id) ?? [];
      current.push(item);
      grouped.set(item.order_id, current);
    }
    return grouped;
  }, [items]);

  const filteredOrders = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return orders.filter((order) => {
      const matchesSearch =
        !normalizedSearch ||
        order.order_number.toLocaleLowerCase().includes(normalizedSearch) ||
        order.customer_name.toLocaleLowerCase().includes(normalizedSearch) ||
        order.customer_email?.toLocaleLowerCase().includes(normalizedSearch);
      const matchesCustomer =
        customerFilter === "all" || order.customer_id === customerFilter;
      const matchesStatus =
        statusFilter === "all" || order.status === statusFilter;
      const matchesPayment =
        paymentFilter === "all" || order.payment_status === paymentFilter;
      const matchesFrom = !dateFrom || order.order_date >= dateFrom;
      const matchesTo = !dateTo || order.order_date <= dateTo;
      return (
        matchesSearch &&
        matchesCustomer &&
        matchesStatus &&
        matchesPayment &&
        matchesFrom &&
        matchesTo
      );
    });
  }, [
    customerFilter,
    dateFrom,
    dateTo,
    orders,
    paymentFilter,
    search,
    statusFilter,
  ]);

  const activeOrders = orders.filter((order) => order.status !== "cancelled");
  const pendingCount = orders.filter((order) => order.status === "pending").length;
  const dueCount = activeOrders.filter(
    (order) => order.payment_status !== "paid",
  ).length;
  const hasActiveProducts = products.some((product) => product.is_active);
  const collectedAmount = activeOrders.reduce(
    (total, order) => total + order.amount_paid,
    0,
  );

  function handleSaved(order: Order) {
    setOrders((current) => {
      const exists = current.some((item) => item.id === order.id);
      return exists
        ? current.map((item) => (item.id === order.id ? order : item))
        : [order, ...current];
    });
    setDialog(null);
  }

  function handleStatusUpdated(order: Order) {
    setOrders((current) =>
      current.map((item) => (item.id === order.id ? order : item)),
    );
    setDialog(null);
  }

  return (
    <section className="orders-page">
      <div className="orders-page-heading">
        <div>
          <p className="overview-eyebrow">
            {isRestaurantBusiness
              ? "RESTAURANT ORDERS & KITCHEN"
              : "SALES & FULFILLMENT"}
          </p>
          <h1>{isRestaurantBusiness ? "Orders & Kitchen" : "Orders"}</h1>
          <p className="orders-page-subtitle">
            {isRestaurantBusiness
              ? "Receive dine-in, takeaway, and delivery orders, handle billing, and track kitchen preparation."
              : "Manage customer orders, payments, and fulfillment in one place."}
          </p>
        </div>
        {canManage && (
          <button
            className="order-primary-button"
            onClick={() => setDialog({ mode: "create" })}
            disabled={customers.length === 0 || !hasActiveProducts}
            type="button"
          >
            <span aria-hidden="true">+</span>
            Create order
          </button>
        )}
      </div>

      {isRestaurantBusiness && (
        <div
          aria-label="Orders and kitchen queue views"
          className="restaurant-catalog-tabs"
          role="tablist"
        >
          <button
            aria-selected={activeTab === "orders"}
            className={`restaurant-catalog-tab${activeTab === "orders" ? " is-active" : ""}`}
            onClick={() => setActiveTab("orders")}
            role="tab"
            type="button"
          >
            Customer Orders &amp; Billing ({orders.length})
          </button>
          <button
            aria-selected={activeTab === "kitchen"}
            className={`restaurant-catalog-tab${activeTab === "kitchen" ? " is-active" : ""}`}
            onClick={() => setActiveTab("kitchen")}
            role="tab"
            type="button"
          >
            Kitchen Preparation Queue (
            {
              kitchenTickets.filter((t) =>
                ["queued", "preparing", "ready"].includes(t.status),
              ).length
            }{" "}
            active)
          </button>
        </div>
      )}

      {isRestaurantBusiness && activeTab === "kitchen" ? (
        <KitchenManagement
          embedded
          loadError={kitchenLoadError}
          staffNames={staffNames}
          tickets={kitchenTickets}
        />
      ) : (
        <>

      {loadError && (
        <p className="order-page-error" role="alert">
          Some order data could not be loaded: {loadError}
        </p>
      )}

      <div aria-label="Order summary" className="order-summary-grid">
        <SummaryCard
          icon="orders"
          label="Active orders"
          tone="mint"
          value={activeOrders.length.toLocaleString()}
        />
        <SummaryCard
          icon="overview"
          label="Pending confirmation"
          tone="amber"
          value={pendingCount.toLocaleString()}
        />
        <SummaryCard
          icon="customers"
          label="Payments due"
          tone="blue"
          value={dueCount.toLocaleString()}
        />
        <SummaryCard
          icon="overview"
          label="Collected"
          tone="violet"
          value={currencyFormatter.format(collectedAmount)}
        />
      </div>

      <div className="orders-card">
        <div className="orders-toolbar">
          <div className="order-search">
            <svg
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.7"
              viewBox="0 0 24 24"
            >
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              aria-label="Search order ID, customer name, or email"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search orders or customers..."
              type="search"
              value={search}
            />
            {search && (
              <button
                aria-label="Clear search"
                className="order-search-clear"
                onClick={() => setSearch("")}
                type="button"
              >
                ×
              </button>
            )}
          </div>

          <div className="orders-filter-row">
            <label className="order-filter">
              <span>Customer</span>
              <select
                aria-label="Filter by customer"
                onChange={(event) => setCustomerFilter(event.target.value)}
                value={customerFilter}
              >
                <option value="all">All customers</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="order-filter">
              <span>Status</span>
              <select
                aria-label="Filter by order status"
                onChange={(event) =>
                  setStatusFilter(event.target.value as StatusFilter)
                }
                value={statusFilter}
              >
                <option value="all">All statuses</option>
                {(Object.keys(statusLabels) as OrderStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="order-filter">
              <span>Payment</span>
              <select
                aria-label="Filter by payment status"
                onChange={(event) =>
                  setPaymentFilter(event.target.value as PaymentFilter)
                }
                value={paymentFilter}
              >
                <option value="all">All payments</option>
                {(Object.keys(paymentLabels) as PaymentStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {paymentLabels[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="order-filter order-date-filter">
              <span>From</span>
              <input
                aria-label="Filter orders from date"
                onChange={(event) => setDateFrom(event.target.value)}
                type="date"
                value={dateFrom}
              />
            </label>
            <label className="order-filter order-date-filter">
              <span>To</span>
              <input
                aria-label="Filter orders through date"
                onChange={(event) => setDateTo(event.target.value)}
                type="date"
                value={dateTo}
              />
            </label>
          </div>
        </div>

        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Customer</th>
                <th scope="col">Date</th>
                <th scope="col">Items</th>
                <th scope="col">Total</th>
                <th scope="col">Order status</th>
                <th scope="col">Payment</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((order) => {
                const orderItems = itemsByOrder.get(order.id) ?? [];
                return (
                  <tr key={order.id}>
                    <td>
                      <button
                        className="order-number-link"
                        onClick={() => setDialog({ mode: "view", order })}
                        type="button"
                      >
                        {order.order_number}
                      </button>
                    </td>
                    <td>
                      <span className="order-customer-name">
                        {order.customer_name}
                      </span>
                      {order.customer_email && (
                        <span className="order-customer-email">
                          {order.customer_email}
                        </span>
                      )}
                    </td>
                    <td>{displayDate(order.order_date)}</td>
                    <td>{orderItems.reduce((sum, item) => sum + item.quantity, 0)}</td>
                    <td className="order-total-cell">
                      {currencyFormatter.format(order.total_amount)}
                    </td>
                    <td>
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td>
                      <PaymentStatusBadge status={order.payment_status} />
                    </td>
                    <td>
                      <div className="order-row-actions">
                        <button
                          aria-label={`View ${order.order_number}`}
                          onClick={() => setDialog({ mode: "view", order })}
                          type="button"
                        >
                          View
                        </button>
                        {canManage && order.status === "pending" && (
                          <button
                            aria-label={`Edit ${order.order_number}`}
                            onClick={() => setDialog({ mode: "edit", order })}
                            type="button"
                          >
                            Edit
                          </button>
                        )}
                        {canManage && (
                          <button
                            aria-label={`Manage ${order.order_number}`}
                            onClick={() => setDialog({ mode: "manage", order })}
                            type="button"
                          >
                            Manage
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {filteredOrders.length === 0 && (
            <div className="orders-empty-state">
              <div aria-hidden="true" className="orders-empty-icon">
                <DashboardIcon name="orders" />
              </div>
              <h2>{orders.length === 0 ? "No orders yet" : "No matching orders"}</h2>
              <p>
                {orders.length === 0
                  ? "Create an order for a customer to get started."
                  : "Try changing your search or filters."}
              </p>
              {canManage && orders.length === 0 && (
                <button
                  className="order-primary-button"
                  disabled={customers.length === 0 || !hasActiveProducts}
                  onClick={() => setDialog({ mode: "create" })}
                  type="button"
                >
                  Create your first order
                </button>
              )}
              {canManage && orders.length === 0 && customers.length === 0 && (
                <p className="orders-empty-hint">
                  Add a customer before creating an order.
                </p>
              )}
              {canManage && orders.length === 0 && products.length === 0 && (
                <p className="orders-empty-hint">
                  Add a product before creating an order.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="orders-table-footer">
          Showing <strong>{filteredOrders.length}</strong> of{" "}
          <strong>{orders.length}</strong> orders
        </div>
      </div>
        </>
      )}

      {dialog?.mode === "create" && (
        <OrderEditor
          customers={customers}
          enabledServiceTypes={enabledServiceTypes}
          items={[]}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          order={null}
          products={products}
        />
      )}
      {dialog?.mode === "edit" && (
        <OrderEditor
          customers={customers}
          enabledServiceTypes={enabledServiceTypes}
          items={itemsByOrder.get(dialog.order.id) ?? []}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          order={dialog.order}
          products={products}
        />
      )}
      {dialog?.mode === "view" && (
        <OrderDetails
          items={itemsByOrder.get(dialog.order.id) ?? []}
          onClose={() => setDialog(null)}
          operations={orderOperationsByOrderId?.[dialog.order.id]}
          order={dialog.order}
        />
      )}
      {dialog?.mode === "manage" && canManage && (
        <OrderStatusEditor
          onClose={() => setDialog(null)}
          onSaved={handleStatusUpdated}
          order={dialog.order}
        />
      )}
    </section>
  );
}

function OrderEditor({
  order,
  items: orderItems,
  customers,
  products,
  enabledServiceTypes,
  onClose,
  onSaved,
}: {
  order: Order | null;
  items: OrderItem[];
  customers: CustomerOption[];
  products: ProductOption[];
  enabledServiceTypes?: RestaurantServiceType[];
  onClose: () => void;
  onSaved: (order: Order) => void;
}) {
  const initialLines = order
    ? orderItems.map((item) => ({
        productId: item.product_id,
        quantity: item.quantity,
      }))
    : [];
  const [lines, setLines] = useState<OrderLineInput[]>(initialLines);
  const [discount, setDiscount] = useState(
    order?.discount_amount.toFixed(2) ?? "0.00",
  );
  const [amountPaid, setAmountPaid] = useState(
    order?.amount_paid.toFixed(2) ?? "0.00",
  );
  const [orderDate, setOrderDate] = useState(order?.order_date ?? localDateValue());
  const [serviceType, setServiceType] = useState<RestaurantServiceType>(
    order?.service_type ?? enabledServiceTypes?.[0] ?? "dine_in",
  );
  const [deliveryAddress, setDeliveryAddress] = useState(
    order?.delivery_address ?? "",
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const submitGuard = useRef(false);

  const subtotal = lines.reduce((total, line) => {
    const product = products.find((candidate) => candidate.id === line.productId);
    return total + (product?.selling_price ?? 0) * line.quantity;
  }, 0);
  const discountValue = Number(discount) || 0;
  const total = Math.max(0, subtotal - discountValue);
  const paidValue = Number(amountPaid) || 0;
  const hasInvalidLines =
    lines.length === 0 ||
    lines.some((line) => {
      const product = products.find((candidate) => candidate.id === line.productId);
      return (
        !product ||
        !product.is_active ||
        !Number.isInteger(line.quantity) ||
        line.quantity < 1 ||
        line.quantity > product.available_stock
      );
    });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current) return;
    submitGuard.current = true;
    setIsSaving(true);
    setErrorMessage("");
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    formData.set("items", JSON.stringify(lines));
    try {
      const result = await saveOrder(order?.id ?? null, formData);
      if (result.success) {
        onSaved(result.order);
      } else {
        setErrorMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
      }
    } catch (error) {
      setErrorMessage(getActionError(error));
    } finally {
      submitGuard.current = false;
      setIsSaving(false);
    }
  }

  return (
    <Modal
      className="order-editor-modal"
      onClose={onClose}
      title={order ? `Edit ${order.order_number}` : "Create an order"}
    >
      <form className="order-editor-form" onSubmit={handleSubmit}>
        {errorMessage && (
          <p className="order-form-error" role="alert">
            {errorMessage}
          </p>
        )}
        {customers.length === 0 && (
          <p className="order-inventory-notice" role="status">
            Add a customer before creating an order.
          </p>
        )}
        {!products.some((product) => product.is_active) && (
          <p className="order-inventory-notice" role="status">
            Add or activate a product before creating an order.
          </p>
        )}
        <div className="order-form-grid">
          <label className="order-form-field">
            <span>Customer</span>
            <select
              aria-invalid={Boolean(fieldErrors.customerId)}
              defaultValue={order?.customer_id ?? ""}
              name="customerId"
              required
            >
              <option disabled value="">
                Select a customer
              </option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                  {customer.email ? ` · ${customer.email}` : ""}
                </option>
              ))}
            </select>
            {fieldErrors.customerId && (
              <small>{fieldErrors.customerId}</small>
            )}
          </label>
          <label className="order-form-field">
            <span>Order date</span>
            <input
              aria-invalid={Boolean(fieldErrors.orderDate)}
              name="orderDate"
              onChange={(event) => setOrderDate(event.target.value)}
              required
              type="date"
              value={orderDate}
            />
            {fieldErrors.orderDate && <small>{fieldErrors.orderDate}</small>}
          </label>
        </div>

        {enabledServiceTypes && enabledServiceTypes.length > 0 && (
          <div className="order-form-grid">
            <label className="order-form-field">
              <span>Service type</span>
              <select
                name="serviceType"
                onChange={(event) =>
                  setServiceType(event.target.value as RestaurantServiceType)
                }
                value={serviceType}
              >
                {enabledServiceTypes.map((type) => (
                  <option key={type} value={type}>
                    {serviceTypeLabels[type]}
                  </option>
                ))}
              </select>
            </label>
            {serviceType === "delivery" && (
              <label className="order-form-field">
                <span>Delivery address</span>
                <input
                  maxLength={300}
                  name="deliveryAddress"
                  onChange={(event) => setDeliveryAddress(event.target.value)}
                  placeholder="Street address, apartment, instructions..."
                  type="text"
                  value={deliveryAddress}
                />
              </label>
            )}
          </div>
        )}

        <div className="order-lines-heading">
          <div>
            <h3>Products</h3>
            <p>Current prices and stock are checked again when saved.</p>
          </div>
          <button
            className="order-secondary-button"
            disabled={lines.length >= 50}
            onClick={() => setLines((current) => [...current, { productId: "", quantity: 1 }])}
            type="button"
          >
            + Add product
          </button>
        </div>
        {fieldErrors.items && (
          <p className="order-field-error" role="alert">
            {fieldErrors.items}
          </p>
        )}
        <div className="order-lines-list">
          {lines.length === 0 && (
            <div className="order-lines-empty">
              Select Add product to add items to this order.
            </div>
          )}
          {lines.map((line, index) => {
            const selected = products.find(
              (product) => product.id === line.productId,
            );
            const selectedByOtherLines = new Set(
              lines
                .filter((_, lineIndex) => lineIndex !== index)
                .map((otherLine) => otherLine.productId),
            );
            return (
              <div className="order-line-row" key={`line-${index}`}>
                <label className="order-form-field order-product-field">
                  <span className="visually-hidden">Product {index + 1}</span>
                  <select
                    aria-label={`Product ${index + 1}`}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((currentLine, lineIndex) =>
                          lineIndex === index
                            ? { ...currentLine, productId: event.target.value }
                            : currentLine,
                        ),
                      )
                    }
                    value={line.productId}
                  >
                    <option value="">Select a product</option>
                    {products.map((product) => (
                      <option
                        disabled={
                          !product.is_active ||
                          (selectedByOtherLines.has(product.id) &&
                            product.id !== line.productId)
                        }
                        key={product.id}
                        value={product.id}
                      >
                        {product.name} · {product.sku} ·{" "}
                        {currencyFormatter.format(product.selling_price)} ·{" "}
                        {product.available_stock} available
                        {!product.is_active ? " · inactive" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="order-form-field order-quantity-field">
                  <span className="visually-hidden">Quantity</span>
                  <input
                    aria-label={`Quantity for product ${index + 1}`}
                    min={1}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      setLines((current) =>
                        current.map((currentLine, lineIndex) =>
                          lineIndex === index
                            ? { ...currentLine, quantity: value }
                            : currentLine,
                        ),
                      );
                    }}
                    type="number"
                    value={line.quantity}
                  />
                </label>
                <span className="order-line-total">
                  {currencyFormatter.format(
                    (selected?.selling_price ?? 0) * line.quantity,
                  )}
                  {selected && (
                    <small
                      className={
                        line.quantity > selected.available_stock
                          ? "order-stock-warning"
                          : undefined
                      }
                    >
                      {line.quantity > selected.available_stock
                        ? `Only ${selected.available_stock} in stock`
                        : `${selected.available_stock} in stock`}
                    </small>
                  )}
                </span>
                <button
                  aria-label={`Remove product ${index + 1}`}
                  className="order-line-remove"
                  onClick={() =>
                    setLines((current) =>
                      current.filter((_, lineIndex) => lineIndex !== index),
                    )
                  }
                  type="button"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>

        <div className="order-totals-panel">
          <div className="order-totals-values">
            <span>Subtotal</span>
            <strong>{currencyFormatter.format(subtotal)}</strong>
            <label htmlFor="order-discount">Discount</label>
            <div className="order-money-input">
              <span>₹</span>
              <input
                aria-invalid={Boolean(fieldErrors.discountAmount)}
                id="order-discount"
                min={0}
                name="discountAmount"
                onChange={(event) => setDiscount(event.target.value)}
                step="0.01"
                type="number"
                value={discount}
              />
            </div>
            {fieldErrors.discountAmount && (
              <small className="order-total-error">
                {fieldErrors.discountAmount}
              </small>
            )}
            <span className="order-grand-total-label">Order total</span>
            <strong className="order-grand-total">
              {currencyFormatter.format(total)}
            </strong>
            <label htmlFor="order-paid">Amount paid</label>
            <div className="order-money-input">
              <span>₹</span>
              <input
                aria-invalid={Boolean(fieldErrors.amountPaid)}
                id="order-paid"
                min={0}
                name="amountPaid"
                onChange={(event) => setAmountPaid(event.target.value)}
                step="0.01"
                type="number"
                value={amountPaid}
              />
            </div>
          </div>
          <div className="order-payment-preview">
            <span>Payment status</span>
            <PaymentStatusBadge status={getPaymentStatus(paidValue, total)} />
            {paidValue > total && (
              <small className="order-total-error">
                Amount paid cannot exceed the order total.
              </small>
            )}
          </div>
        </div>

        <div className="order-form-footer">
          <span>New orders start as Pending. Confirm to reserve stock.</span>
          <div>
            <button
              className="order-cancel-button"
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="order-primary-button"
              disabled={
                isSaving ||
                customers.length === 0 ||
                products.length === 0 ||
                hasInvalidLines ||
                discountValue > subtotal ||
                paidValue > total
              }
              type="submit"
            >
              {isSaving ? "Saving..." : order ? "Save changes" : "Create order"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function OrderDetails({
  order,
  items,
  operations,
  onClose,
}: {
  order: Order;
  items: OrderItem[];
  operations?: OrderOperationsSummary;
  onClose: () => void;
}) {
  return (
    <Modal
      className="order-details-modal"
      onClose={onClose}
      title={order.order_number}
    >
      <div className="order-detail-content">
        <div className="order-detail-banner">
          <div>
            <span>Order status</span>
            <OrderStatusBadge status={order.status} />
          </div>
          <div>
            <span>Payment</span>
            <PaymentStatusBadge status={order.payment_status} />
          </div>
          <div>
            <span>Order date</span>
            <strong>{displayDate(order.order_date)}</strong>
          </div>
        </div>
        <div className="order-detail-customer">
          <div>
            <span className="order-detail-label">Customer</span>
            <strong>{order.customer_name}</strong>
          </div>
          {order.customer_email && (
            <div>
              <span className="order-detail-label">Email</span>
              <strong>{order.customer_email}</strong>
            </div>
          )}
          {order.customer_phone && (
            <div>
              <span className="order-detail-label">Phone</span>
              <strong>{order.customer_phone}</strong>
            </div>
          )}
        </div>
        <div className="order-detail-items">
          <h3>Ordered products</h3>
          {items.map((item) => (
            <div className="order-detail-item" key={item.id}>
              <div>
                <strong>{item.product_name}</strong>
                <span>
                  {item.product_sku} · {item.quantity} ×{" "}
                  {currencyFormatter.format(item.unit_price)}
                </span>
              </div>
              <strong>{currencyFormatter.format(item.line_total)}</strong>
            </div>
          ))}
          {items.length === 0 && (
            <p className="orders-empty-hint">No item details are available.</p>
          )}
        </div>
        {operations &&
          (operations.shipment ||
            operations.payment ||
            operations.returns.length > 0) && (
            <div className="order-detail-items">
              <h3>Fulfillment, Payment &amp; Returns</h3>
              {operations.shipment && (
                <div className="order-detail-item">
                  <div>
                    <strong>
                      Shipment ({operations.shipment.status.replace("_", " ")})
                    </strong>
                    <span>
                      {operations.shipment.carrier} ·{" "}
                      {operations.shipment.shippingMethod}
                      {operations.shipment.trackingNumber
                        ? ` · Tracking: ${operations.shipment.trackingNumber}`
                        : ""}
                    </span>
                  </div>
                  <Link
                    className="order-secondary-button"
                    href="/dashboard/fulfillment"
                  >
                    Fulfillment
                  </Link>
                </div>
              )}
              {operations.payment && (
                <div className="order-detail-item">
                  <div>
                    <strong>
                      {operations.payment.transactionNumber} (
                      {operations.payment.status.replace("_", " ")})
                    </strong>
                    <span>
                      {operations.payment.provider.toUpperCase()}
                      {operations.payment.providerReference
                        ? ` · Ref: ${operations.payment.providerReference}`
                        : ""}
                      {operations.payment.refundedAmount > 0
                        ? ` · Refunded: ${currencyFormatter.format(operations.payment.refundedAmount)}`
                        : ""}
                    </span>
                  </div>
                  <Link
                    className="order-secondary-button"
                    href="/dashboard/payments"
                  >
                    Payments
                  </Link>
                </div>
              )}
              {operations.returns.map((ret) => (
                <div className="order-detail-item" key={ret.returnNumber}>
                  <div>
                    <strong>
                      {ret.returnNumber} ({ret.status})
                    </strong>
                    <span>
                      Refund: {currencyFormatter.format(ret.refundAmount)}
                    </span>
                  </div>
                  <Link
                    className="order-secondary-button"
                    href="/dashboard/returns"
                  >
                    Returns
                  </Link>
                </div>
              ))}
            </div>
          )}
        <div className="order-detail-totals">
          <div>
            <span>Subtotal</span>
            <strong>{currencyFormatter.format(order.subtotal)}</strong>
          </div>
          <div>
            <span>Discount</span>
            <strong>−{currencyFormatter.format(order.discount_amount)}</strong>
          </div>
          <div>
            <span>Order total</span>
            <strong>{currencyFormatter.format(order.total_amount)}</strong>
          </div>
          <div>
            <span>Amount paid</span>
            <strong>{currencyFormatter.format(order.amount_paid)}</strong>
          </div>
          <div>
            <span>Balance due</span>
            <strong>
              {currencyFormatter.format(order.total_amount - order.amount_paid)}
            </strong>
          </div>
        </div>
        <div className="order-detail-footer">
          <button className="order-secondary-button" onClick={onClose} type="button">
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

function OrderStatusEditor({
  order,
  onClose,
  onSaved,
}: {
  order: Order;
  onClose: () => void;
  onSaved: (order: Order) => void;
}) {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [amountPaid, setAmountPaid] = useState(order.amount_paid.toFixed(2));
  const [errorMessage, setErrorMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const submitGuard = useRef(false);
  const allowedStatuses = nextStatuses[order.status];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current) return;
    submitGuard.current = true;
    setIsSaving(true);
    setErrorMessage("");
    try {
      const result = await changeOrderStatus(
        order.id,
        new FormData(event.currentTarget),
      );
      if (result.success) {
        onSaved(result.order);
      } else {
        setErrorMessage(result.message);
      }
    } catch (error) {
      setErrorMessage(getActionError(error));
    } finally {
      submitGuard.current = false;
      setIsSaving(false);
    }
  }

  return (
    <Modal
      className="order-status-modal"
      onClose={onClose}
      title={`Manage ${order.order_number}`}
    >
      <form className="order-status-form" onSubmit={handleSubmit}>
        <p className="order-status-current">
          Current status <OrderStatusBadge status={order.status} />
        </p>
        {errorMessage && (
          <p className="order-form-error" role="alert">
            {errorMessage}
          </p>
        )}
        <label className="order-form-field">
          <span>Update order status</span>
          <select
            name="status"
            onChange={(event) => setStatus(event.target.value as OrderStatus)}
            value={status}
          >
            {allowedStatuses.map((nextStatus) => (
              <option key={nextStatus} value={nextStatus}>
                {statusLabels[nextStatus]}
              </option>
            ))}
          </select>
        </label>
        <label className="order-form-field">
          <span>Amount paid</span>
          <div className="order-money-input">
            <span>₹</span>
            <input
              max={order.total_amount}
              min={0}
              name="amountPaid"
              onChange={(event) => setAmountPaid(event.target.value)}
              step="0.01"
              type="number"
              value={amountPaid}
            />
          </div>
          <small>
            Balance due:{" "}
            {currencyFormatter.format(
              Math.max(0, order.total_amount - (Number(amountPaid) || 0)),
            )}
          </small>
        </label>
        {status === "confirmed" && order.status === "pending" && (
          <p className="order-inventory-notice">
            Confirming reserves the ordered quantities from available stock.
          </p>
        )}
        {status === "cancelled" &&
          (order.status === "confirmed" || order.status === "processing") && (
            <p className="order-inventory-notice">
              Cancelling restores the reserved quantities to product stock.
            </p>
          )}
        {status === "cancelled" && order.status === "pending" && (
          <p className="order-inventory-notice">
            This pending order has not reserved stock, so no inventory will change.
          </p>
        )}
        <div className="order-form-footer">
          <span>
            {order.status === "shipped"
              ? "Shipped orders can only be marked Delivered."
              : order.status === "delivered" || order.status === "cancelled"
                ? "This order is closed; only payment details can be updated."
                : "Status changes follow the order fulfillment workflow."}
          </span>
          <div>
            <button
              className="order-cancel-button"
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="order-primary-button"
              disabled={isSaving || (Number(amountPaid) || 0) > order.total_amount}
              type="submit"
            >
              {isSaving ? "Saving..." : "Save update"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
