import React from "react";
import { BackendStatus, PageId } from "../types/climate";

interface NavbarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  status: BackendStatus | null;
  bootError: string | null;
  isSimulating: boolean;
}

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "explorer", label: "Forecast Explorer" },
  { id: "scenarios", label: "Scenario Lab" },
  { id: "impacts", label: "Impact Explorer" },
  { id: "validation", label: "Scientific Validation" },
];

export const Navbar: React.FC<NavbarProps> = ({
  activePage,
  onSelectPage,
  status,
  bootError,
  isSimulating,
}) => {
  const ready = Boolean(status?.ready) && !bootError;

  return (
    <header className="top-nav">
      <div className="brand-block">
        <div className="brand-mark" aria-hidden="true">
          MV
        </div>
        <div>
          <div className="brand-title">MONSOONVERSE</div>
          <div className="brand-subtitle">Multiverse of Monsoon</div>
        </div>
      </div>

      <nav className="nav-tabs" aria-label="Dashboard sections">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-tab ${activePage === item.id ? "active" : ""}`}
            onClick={() => onSelectPage(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="status-cluster">
        <span className={`status-pill ${ready ? "ready" : "error"}`}>
          <span className="status-dot" />
          {isSimulating
            ? "Running CPU Inference..."
            : ready
              ? `${status?.model_name ?? "v3"} Ready`
              : "Backend Offline / Not Ready"}
        </span>
        {status?.ready && (
          <span className="meta-chip">{status.device.toUpperCase()} • {status.cpu_threads} Threads</span>
        )}
      </div>
    </header>
  );
};
