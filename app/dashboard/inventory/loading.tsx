export default function InventoryLoading() {
  return (
    <section aria-label="Loading inventory" className="inventory-page">
      <div className="inventory-page-heading">
        <div>
          <div className="inventory-skeleton inventory-skeleton-eyebrow" />
          <div className="inventory-skeleton inventory-skeleton-title" />
          <div className="inventory-skeleton inventory-skeleton-subtitle" />
        </div>
      </div>
      <div className="inventory-summary-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            aria-hidden="true"
            className="inventory-skeleton inventory-skeleton-card"
            key={index}
          />
        ))}
      </div>
      <div aria-hidden="true" className="inventory-skeleton inventory-skeleton-panel" />
      <div aria-hidden="true" className="inventory-skeleton inventory-skeleton-panel" />
    </section>
  );
}
