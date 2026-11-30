/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { Layout } from "./components";
import { 
  Dashboard, Tasks, TaskDetails, Wallet, 
  Referrals, Profile, Offerwall, Support 
} from "./pages";
import { TelegramProvider } from "./contexts/TelegramContext";
import { AlertsProvider } from "./contexts/AlertsContext";

export default function App() {
  return (
    <TelegramProvider>
      <AlertsProvider>
        <Router>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="tasks" element={<Tasks />} />
              <Route path="offerwall" element={<Offerwall />} />
              <Route path="tasks/:id" element={<TaskDetails />} />
              <Route path="wallet" element={<Wallet />} />
              <Route path="profile" element={<Profile />} />
              <Route path="referrals" element={<Referrals />} />
              <Route path="support" element={<Support />} />
            </Route>
          </Routes>
        </Router>
      </AlertsProvider>
    </TelegramProvider>
  );
}
