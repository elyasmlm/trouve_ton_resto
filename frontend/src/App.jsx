import { lazy, useEffect } from 'react'
import { createRoutesFromElements, Route } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import RequireAuth from './auth/RequireAuth.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'

// Chaque page n'est téléchargée que quand on l'ouvre : la première visite reste légère
const Security = lazy(() => import('./pages/Security.jsx'))
const DeleteAccount = lazy(() => import('./pages/DeleteAccount.jsx'))
const Conditions = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Conditions })))
const Confidentialite = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Confidentialite })))
const MentionsLegales = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.MentionsLegales })))
const RestoStats = lazy(() => import('./pages/RestoStats.jsx'))
const Badges = lazy(() => import('./pages/Badges.jsx'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'))
const Register = lazy(() => import('./pages/Register.jsx'))
const Account = lazy(() => import('./pages/Account.jsx'))
const Settings = lazy(() => import('./pages/Settings.jsx'))
const Preferences = lazy(() => import('./pages/Preferences.jsx'))
const Lists = lazy(() => import('./pages/Lists.jsx'))
const ListDetail = lazy(() => import('./pages/ListDetail.jsx'))
const AddResto = lazy(() => import('./pages/AddResto.jsx'))
const Admin = lazy(() => import('./pages/Admin.jsx'))
const EditResto = lazy(() => import('./pages/EditResto.jsx'))
const MesRestos = lazy(() => import('./pages/MesRestos.jsx'))
const ReportUsurpation = lazy(() => import('./pages/ReportUsurpation.jsx'))
const ProfileEdit = lazy(() => import('./pages/ProfileEdit.jsx'))
const RestoDetail = lazy(() => import('./pages/RestoDetail.jsx'))
const Notifications = lazy(() => import('./pages/Notifications.jsx'))
const NotFound = lazy(() => import('./pages/NotFound.jsx'))
const Search = lazy(() => import('./pages/Search.jsx'))

const Member = lazy(() => import('./pages/Member.jsx'))
const Tastes = lazy(() => import('./pages/Tastes.jsx'))
const Community = lazy(() => import('./pages/Community.jsx'))
const Sponsor = lazy(() => import('./pages/Sponsor.jsx'))
const Groups = lazy(() => import('./pages/Groups.jsx'))
const Group = lazy(() => import('./pages/Group.jsx'))
const JoinGroup = lazy(() => import('./pages/JoinGroup.jsx'))
const Recap = lazy(() => import('./pages/Recap.jsx'))
const Friends = lazy(() => import('./pages/Friends.jsx'))

// Les pages qu'on ouvre le plus : téléchargées pendant un temps mort, pour s'afficher dès qu'on les touche
const NEXT = [
  () => import('./pages/RestoDetail.jsx'),
  () => import('./pages/Search.jsx'),
  () => import('./components/SearchMap.jsx'),
  () => import('./pages/Friends.jsx'),
  () => import('./pages/Account.jsx'),
  () => import('./pages/Member.jsx'),
  () => import('./pages/Lists.jsx'),
  () => import('./pages/ListDetail.jsx'),
  () => import('./pages/Notifications.jsx'),
]

const ROUTES = createRoutesFromElements(
  <>
    <Route index element={<Home />} />
    <Route path="recherche" element={<Search />} />
    <Route path="communaute" element={<Community />} />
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
      path="restos/:id/corriger"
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
      path="compte/algorithme"
      element={
        <RequireAuth>
          <Tastes />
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
      path="reglages"
      element={
        <RequireAuth>
          <Settings />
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
      path="mes-restos/:id/mise-en-avant"
      element={
        <RequireAuth>
          <Sponsor />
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
      path="compte/securite"
      element={
        <RequireAuth>
          <Security />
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
    <Route
      path="bilan"
      element={
        <RequireAuth>
          <Recap />
        </RequireAuth>
      }
    />
    <Route
      path="groupes"
      element={
        <RequireAuth>
          <Groups />
        </RequireAuth>
      }
    />
    <Route
      path="groupes/:id"
      element={
        <RequireAuth>
          <Group />
        </RequireAuth>
      }
    />
    <Route
      path="groupes/rejoindre/:code"
      element={
        <RequireAuth>
          <JoinGroup />
        </RequireAuth>
      }
    />
    <Route path="membres/:username" element={<Member />} />
    <Route
      path="amis"
      element={
        <RequireAuth>
          <Friends />
        </RequireAuth>
      }
    />
    <Route path="connexion" element={<Login />} />
    <Route path="mot-de-passe-oublie" element={<ForgotPassword />} />
    <Route path="inscription" element={<Register />} />
    <Route path="*" element={<NotFound />} />
  </>,
)

export default function App() {
  useEffect(() => {
    if (navigator.connection?.saveData) return undefined
    const timer = setTimeout(() => NEXT.forEach((load) => load().catch(() => {})), 1500)
    return () => clearTimeout(timer)
  }, [])
  return <Layout routes={ROUTES} />
}
