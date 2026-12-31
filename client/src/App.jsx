import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth.jsx";
import { CallProvider } from "./lib/callContext.jsx";
import Layout from "./components/Layout.jsx";
import Landing from "./pages/Landing.jsx";
import Auth from "./pages/Auth.jsx";
import GoogleCallback from "./pages/GoogleCallback.jsx";
import Onboarding from "./pages/Onboarding.jsx";
import Match from "./pages/Match.jsx";
import Matches from "./pages/Matches.jsx";
import Chat from "./pages/Chat.jsx";
import Friends from "./pages/Friends.jsx";
import FriendChat from "./pages/FriendChat.jsx";
import FriendProfile from "./pages/FriendProfile.jsx";
import Profile from "./pages/Profile.jsx";
import Settings from "./pages/Settings.jsx";
import Vip from "./pages/Vip.jsx";
import MatchCall from "./pages/MatchCall.jsx";
import EditProfile from "./pages/EditProfile.jsx";
import Checkin from "./pages/Checkin.jsx";
import Payment from "./pages/Payment.jsx";
import Nearby from "./pages/Nearby.jsx";
import Transactions from "./pages/Transactions.jsx";
import Referral from "./pages/Referral.jsx";
import Admin from "./pages/Admin.jsx";
import Banned from "./pages/Banned.jsx";

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-center text-neutral-500">Memuat…</div>;
  if (!user) return <Navigate to="/masuk" replace />;
  return children;
}

function Onboarded({ children }) {
  const { needsOnboarding } = useAuth();
  if (needsOnboarding) return <Navigate to="/mulai" replace />;
  return children;
}

export default function App() {
  const { ban } = useAuth();
  const { pathname } = useLocation();
  if (ban && pathname !== "/admin") return <Banned />;
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/masuk" element={<Auth />} />
      <Route path="/login-google" element={<GoogleCallback />} />
      <Route path="/admin" element={<Admin />} />
      <Route
        path="/mulai"
        element={
          <Protected>
            <Onboarding />
          </Protected>
        }
      />
      <Route
        element={
          <Protected>
            <Onboarded>
              <CallProvider>
                <Layout />
              </CallProvider>
            </Onboarded>
          </Protected>
        }
      >
        <Route path="/match" element={<Match />} />
        <Route path="/obrolan" element={<Matches />} />
        <Route path="/chat/:id" element={<Chat />} />
        <Route path="/teman" element={<Friends />} />
        <Route path="/teman/:id/profil" element={<FriendProfile />} />
        <Route path="/teman/:id" element={<FriendChat />} />
        <Route path="/profil" element={<Profile />} />
        <Route path="/profil/edit" element={<EditProfile />} />
        <Route path="/checkin" element={<Checkin />} />
        <Route path="/dekat" element={<Nearby />} />
        <Route path="/riwayat" element={<Transactions />} />
        <Route path="/undang" element={<Referral />} />
        <Route path="/pengaturan" element={<Settings />} />
        <Route path="/vip" element={<Vip />} />
        <Route path="/call" element={<MatchCall />} />
        <Route path="/bayar/:ref" element={<Payment />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
