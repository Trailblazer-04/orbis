import Link from "next/link";
import { DashboardIcon } from "@/components/dashboard/dashboard-icon";
import type { DashboardOverviewMetrics } from "@/lib/validations/dashboard-overview";

type InventoryAlertBannerProps = {
  lowStockCount: number;
  outOfStockCount: number;
  products: DashboardOverviewMetrics["lowStockProducts"];
  isRestaurantBusiness?: boolean;
};

const numberFormatter = new Intl.NumberFormat("en-US");

export function InventoryAlertBanner({
  lowStockCount,
  outOfStockCount,
  products,
  isRestaurantBusiness = false,
}: InventoryAlertBannerProps) {
  const totalAffected = lowStockCount + outOfStockCount;
  if (totalAffected === 0) {
    return null;
  }

  const visibleProducts = products.slice(0, 5);
  const remainingCount = Math.max(0, totalAffected - visibleProducts.length);

  return (
    <section
      aria-label="Inventory stock alerts"
      className={`overview-inventory-alert${outOfStockCount > 0 ? " has-critical" : ""}`}
      role="status"
    >
      <div className="overview-inventory-alert-header">
        <div className="overview-inventory-alert-title">
          <span aria-hidden="true" className="overview-inventory-alert-icon">
            <DashboardIcon className="stat-svg-icon" name="inventory" />
          </span>
          <div>
            <strong>
              {numberFormatter.format(totalAffected)}{" "}
              {isRestaurantBusiness
                ? totalAffected === 1
                  ? "kitchen item needs"
                  : "kitchen items need"
                : totalAffected === 1
                  ? "product needs"
                  : "products need"}{" "}
              stock attention
            </strong>
            <p>
              {outOfStockCount > 0 &&
                `${numberFormatter.format(outOfStockCount)} out of stock`}
              {outOfStockCount > 0 && lowStockCount > 0 && " · "}
              {lowStockCount > 0 &&
                `${numberFormatter.format(lowStockCount)} low stock`}
            </p>
          </div>
        </div>

        <Link className="overview-inventory-alert-link" href="/dashboard/inventory">
          {isRestaurantBusiness ? "Open Kitchen Stock →" : "View in Inventory →"}
        </Link>
      </div>

      {visibleProducts.length > 0 && (
        <div className="overview-inventory-alert-items">
          {visibleProducts.map((product) => (
            <div className="overview-inventory-alert-chip" key={product.id}>
              <span
                aria-hidden="true"
                className={`overview-stock-alert-mark ${product.status}`}
              />
              <span className="overview-inventory-alert-name">
                {product.name}
              </span>
              <span className="overview-inventory-alert-qty">
                {product.status === "out_of_stock"
                  ? "Out of stock"
                  : `${numberFormatter.format(product.availableStock)} left`}
              </span>
            </div>
          ))}
          {remainingCount > 0 && (
            <Link
              className="overview-inventory-alert-more"
              href="/dashboard/inventory"
            >
              +{numberFormatter.format(remainingCount)} more
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
