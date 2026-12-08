import { Link, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { BoardPage } from "./pages/BoardPage";
import { DashboardPage } from "./pages/DashboardPage";
import { FreelancersPage } from "./pages/FreelancersPage";
import { JobPage } from "./pages/JobPage";
import { PostJobPage } from "./pages/PostJobPage";
import { ProfilePage } from "./pages/ProfilePage";

function NotFoundPage() {
  return (
    <div className="page">
      <div className="empty-state">
        <h1>Page not found</h1>
        <p>The page you asked for does not exist in this app.</p>
        <Link className="button button-primary" to="/">
          Back to the job board
        </Link>
      </div>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<BoardPage />} />
        <Route path="freelancers" element={<FreelancersPage />} />
        <Route path="post" element={<PostJobPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="job/:id" element={<JobPage />} />
        <Route path="u/:address" element={<ProfilePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
