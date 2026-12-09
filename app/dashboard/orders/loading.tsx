export default function OrdersLoading() {
  return (
    <section aria-label="Loading orders" className="orders-page">
      <div className="orders-page-heading">
        <div>
          <div className="orders-skeleton orders-skeleton-eyebrow" />
          <div className="orders-skeleton orders-skeleton-title" />
          <div className="orders-skeleton orders-skeleton-subtitle" />
        </div>
      </div>
      <div className="order-summary-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            aria-hidden="true"
            className="orders-skeleton orders-skeleton-card"
            key={index}
          />
        ))}
      </div>
      <div aria-hidden="true" className="orders-skeleton orders-skeleton-table" />
    </section>
  );
}
