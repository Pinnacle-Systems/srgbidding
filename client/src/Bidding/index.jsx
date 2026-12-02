import React, { useState, useEffect } from "react";
import { useSelector } from "react-redux";
import {
  useBiddingAuth,
  BiddingAuthProvider,
} from "./context/BiddingAuthContext";
import BiddingLayout from "./layouts/BiddingLayout";

// Current existing components (Acting as Admin/Management views for now)
import Dashboard from "./Dashboard";
import Bids from "./BidsReports";
import CreateBid from "./CreateBid";
import BiddingCommunicationsPage from "./pages/Communications";
import VendorPortal from "./VendorPortal";
import VendorAllocatedItems from "../VendorBidding/pages/VendorAllocatedItems";
import VendorDashboard from "../VendorBidding/pages/VendorDashboard";

function BiddingAppContent() {
  const [currentView, setCurrentView] = useState("dashboard");
  const [editingBidId, setEditingBidId] = useState(null);
  const [selectedBidIdForComms, setSelectedBidIdForComms] = useState(null);
  const { role } = useBiddingAuth();

  // Header "Dashboard" button pushes the BIDDING tab with a fresh resetAt -> always land on the dashboard view
  const resetAt = useSelector(
    (state) =>
      state.openTabs.tabs.find((t) => t.name?.toUpperCase() === "BIDDING")?.params?.resetAt,
  );
  useEffect(() => {
    if (resetAt) setCurrentView("dashboard");
  }, [resetAt]);

  const renderView = () => {
    if (role === "Admin") {
      switch (currentView) {
        case "dashboard":
          return <Dashboard />;
        case "bids":
          return (
            <Bids
              setCurrentView={setCurrentView}
              setEditingBidId={setEditingBidId}
              onOpenCommunications={(bidId) => {
                setSelectedBidIdForComms(bidId);
                setCurrentView("communications");
              }}
            />
          );
        case "create":
          return (
            <CreateBid
              editingBidId={editingBidId}
              onBackToBids={() => {
                setEditingBidId(null);
                setCurrentView("bids");
              }}
            />
          );
        case "communications":
          return (
            <BiddingCommunicationsPage
              initialBidId={selectedBidIdForComms}
              onBackToBids={() => setCurrentView("bids")}
            />
          );
        case "compare":
          return (
            <div className="p-8">
              <h1 className="text-2xl font-bold">
                Quote Comparison Placeholder
              </h1>
            </div>
          );
        default:
          return <Dashboard />;
      }
    }

    if (role === "Vendor") {
      switch (currentView) {
        case "communications":
          return (
            <BiddingCommunicationsPage
              initialBidId={selectedBidIdForComms}
              onBackToBids={() => setCurrentView("bids")}
            />
          );
        case "bids":
          return <VendorAllocatedItems />;
        case "dashboard":
        default:
          return (
            <VendorDashboard
              onNavigateToBids={() => setCurrentView("bids")}
            />
          );
      }
    }

    return (
      <div className="p-8">
        <h1 className="text-2xl font-bold text-red-500">Unauthorized Role</h1>
      </div>
    );
  };

  return (
    <BiddingLayout
      currentView={currentView}
      setCurrentView={setCurrentView}
      role={role}
    >
      {renderView()}
    </BiddingLayout>
  );
}

export default function BiddingApp() {
  return (
    <BiddingAuthProvider>
      <BiddingAppContent />
    </BiddingAuthProvider>
  );
}
