import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider, useSession } from './store/SessionContext';
import { CartProvider } from './store/CartContext';
import { QrEntryPage } from './pages/QrEntryPage';
import { PinEntryPage } from './pages/PinEntryPage';
import { WelcomePage } from './pages/WelcomePage';
import { LanguageSelectPage } from './pages/LanguageSelectPage';
import { HomePage } from './pages/HomePage';
import { SessionExpiredPage } from './pages/SessionExpiredPage';
import { BillPage } from './pages/BillPage';
import { DiningMenuPage } from './pages/dining/DiningMenuPage';
import { FoodItemDetailPage } from './pages/dining/FoodItemDetailPage';
import { ItemAddedPage } from './pages/dining/ItemAddedPage';
import { CartPage } from './pages/dining/CartPage';
import { DeliveryTimePage } from './pages/dining/DeliveryTimePage';
import { CheckoutPage } from './pages/dining/CheckoutPage';
import { OrderConfirmationPage } from './pages/dining/OrderConfirmationPage';
import { HousekeepingHubPage } from './pages/housekeeping/HousekeepingHubPage';
import { HousekeepingRequestPage } from './pages/housekeeping/HousekeepingRequestPage';
import { AmenitiesCataloguePage } from './pages/housekeeping/AmenitiesCataloguePage';
import { RequestConfirmationPage } from './pages/housekeeping/RequestConfirmationPage';
import { MaintenanceHubPage } from './pages/maintenance/MaintenanceHubPage';
import { MaintenanceCategoryPage } from './pages/maintenance/MaintenanceCategoryPage';
import { MaintenanceReportPage } from './pages/maintenance/MaintenanceReportPage';
import { EmergencyHubPage } from './pages/emergency/EmergencyHubPage';
import { EmergencyRequestPage } from './pages/emergency/EmergencyRequestPage';
import { EmergencySentPage } from './pages/emergency/EmergencySentPage';
import { ReceptionChatPage } from './pages/chat/ReceptionChatPage';
import { MyRequestsPage } from './pages/requests/MyRequestsPage';
import { RequestDetailPage } from './pages/requests/RequestDetailPage';
import { RatingPage } from './pages/requests/RatingPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { bootstrap, isLoading, isExpired } = useSession();

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-stayx-navyDark flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin" />
      </div>
    );
  }
  if (isExpired) return <Navigate to="/expired" replace />;
  if (!bootstrap) return <Navigate to="/pin" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Screen 01 — QR Entry */}
      <Route path="/" element={<QrEntryPage />} />
      <Route path="/r/:token" element={<QrEntryPage />} />

      {/* PIN-01 — 4-Digit Guest PIN */}
      <Route path="/pin" element={<PinEntryPage />} />

      {/* EXP-01 — Session Expired */}
      <Route path="/expired" element={<SessionExpiredPage />} />

      {/* Screen 02 — Welcome */}
      <Route
        path="/welcome"
        element={
          <ProtectedRoute>
            <WelcomePage />
          </ProtectedRoute>
        }
      />

      {/* Screens 03 & 03A — Language Selection */}
      <Route
        path="/language"
        element={
          <ProtectedRoute>
            <LanguageSelectPage />
          </ProtectedRoute>
        }
      />

      {/* Screen 04 — Home Dashboard */}
      <Route
        path="/home"
        element={
          <ProtectedRoute>
            <HomePage />
          </ProtectedRoute>
        }
      />

      {/* Screens 05–10 — In-Room Dining */}
      <Route
        path="/dining"
        element={
          <ProtectedRoute>
            <DiningMenuPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dining/item/:id"
        element={
          <ProtectedRoute>
            <FoodItemDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dining/added"
        element={
          <ProtectedRoute>
            <ItemAddedPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dining/cart"
        element={
          <ProtectedRoute>
            <CartPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dining/delivery"
        element={
          <ProtectedRoute>
            <DeliveryTimePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dining/checkout"
        element={
          <ProtectedRoute>
            <CheckoutPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dining/confirmation/:id"
        element={
          <ProtectedRoute>
            <OrderConfirmationPage />
          </ProtectedRoute>
        }
      />

      {/* Screens 12–15, 17 — Housekeeping & Amenities */}
      <Route
        path="/housekeeping"
        element={
          <ProtectedRoute>
            <HousekeepingHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/housekeeping/request"
        element={
          <ProtectedRoute>
            <HousekeepingRequestPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/housekeeping/amenities"
        element={
          <ProtectedRoute>
            <AmenitiesCataloguePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/housekeeping/confirmation"
        element={
          <ProtectedRoute>
            <RequestConfirmationPage titleKey="housekeeping.submittedTitle" />
          </ProtectedRoute>
        }
      />

      {/* Screens 18–23 — Maintenance */}
      <Route
        path="/maintenance"
        element={
          <ProtectedRoute>
            <MaintenanceHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/maintenance/category/:category"
        element={
          <ProtectedRoute>
            <MaintenanceCategoryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/maintenance/report"
        element={
          <ProtectedRoute>
            <MaintenanceReportPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/maintenance/confirmation"
        element={
          <ProtectedRoute>
            <RequestConfirmationPage titleKey="maintenance.submittedTitle" />
          </ProtectedRoute>
        }
      />

      {/* Screens 24–27 — Emergency & SOS */}
      <Route
        path="/emergency"
        element={
          <ProtectedRoute>
            <EmergencyHubPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/emergency/request/:code"
        element={
          <ProtectedRoute>
            <EmergencyRequestPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/emergency/sent"
        element={
          <ProtectedRoute>
            <EmergencySentPage />
          </ProtectedRoute>
        }
      />

      {/* Screens 28–29 — Reception Chat */}
      <Route
        path="/chat"
        element={
          <ProtectedRoute>
            <ReceptionChatPage />
          </ProtectedRoute>
        }
      />

      {/* Screens 30, 31, 31A, 11, RATE-01 — Requests, Tracking & Rating */}
      <Route
        path="/requests"
        element={
          <ProtectedRoute>
            <MyRequestsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/requests/:id"
        element={
          <ProtectedRoute>
            <RequestDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/requests/:id/rate"
        element={
          <ProtectedRoute>
            <RatingPage />
          </ProtectedRoute>
        }
      />

      {/* BILL-01 — Feature-flagged proposed bill screen */}
      <Route
        path="/bill"
        element={
          <ProtectedRoute>
            <BillPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <CartProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </CartProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}
export default App;
