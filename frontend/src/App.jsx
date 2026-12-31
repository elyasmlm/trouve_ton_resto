import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import RequireAuth from './auth/RequireAuth.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import DeleteAccount from './pages/DeleteAccount.jsx'
import { Conditions, Confidentialite, MentionsLegales } from './pages/Legal.jsx'
import RestoStats from './pages/RestoStats.jsx'
import Badges from './pages/Badges.jsx'
import ForgotPassword from './pages/ForgotPassword.jsx'
import Register from './pages/Register.jsx'
import Account from './pages/Account.jsx'
import Preferences from './pages/Preferences.jsx'
import Lists from './pages/Lists.jsx'
import ListDetail from './pages/ListDetail.jsx'
import AddResto from './pages/AddResto.jsx'
import Admin from './pages/Admin.jsx'
import EditResto from './pages/EditResto.jsx'
import MesRestos from './pages/MesRestos.jsx'
import ReportUsurpation from './pages/ReportUsurpation.jsx'
import ProfileEdit from './pages/ProfileEdit.jsx'
import RestoDetail from './pages/RestoDetail.jsx'
import Notifications from './pages/Notifications.jsx'
import NotFound from './pages/NotFound.jsx'
import Search from './pages/Search.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="recherche" element={<Search />} />
        <Route
          path="ajouter"
          element={
            <RequireAuth>
              <AddResto />
            </RequireAuth>
          }
        />
        <Route
          path="listes"
          element={
            <RequireAuth>
              <Lists />
            </RequireAuth>
          }
        />
        <Route path="listes/:id" element={<ListDetail />} />
        <Route path="restos/:id" element={<RestoDetail />} />
        <Route
          path="restos/:id/modifier"
          element={
            <RequireAuth>
              <EditResto />
            </RequireAuth>
          }
        />
        <Route
          path="restos/:id/usurpation"
          element={
            <RequireAuth>
              <ReportUsurpation />
            </RequireAuth>
          }
        />
        <Route
          path="mes-restos"
          element={
            <RequireAuth>
              <MesRestos />
            </RequireAuth>
          }
        />
        <Route
          path="compte/profil"
          element={
            <RequireAuth>
              <ProfileEdit />
            </RequireAuth>
          }
        />
        <Route
          path="notifications"
          element={
            <RequireAuth>
              <Notifications />
            </RequireAuth>
          }
        />
        <Route
          path="compte"
          element={
            <RequireAuth>
              <Account />
            </RequireAuth>
          }
        />
        <Route
          path="preferences"
          element={
            <RequireAuth>
              <Preferences />
            </RequireAuth>
          }
        />
        <Route
          path="admin"
          element={
            <RequireAuth>
              <Admin />
            </RequireAuth>
          }
        />
        <Route
          path="badges"
          element={
            <RequireAuth>
              <Badges />
            </RequireAuth>
          }
        />
        <Route
          path="mes-restos/:id/statistiques"
          element={
            <RequireAuth>
              <RestoStats />
            </RequireAuth>
          }
        />
        <Route
          path="compte/supprimer"
          element={
            <RequireAuth>
              <DeleteAccount />
            </RequireAuth>
          }
        />
        <Route path="mentions-legales" element={<MentionsLegales />} />
        <Route path="confidentialite" element={<Confidentialite />} />
        <Route path="conditions" element={<Conditions />} />
        <Route path="connexion" element={<Login />} />
        <Route path="mot-de-passe-oublie" element={<ForgotPassword />} />
        <Route path="inscription" element={<Register />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}