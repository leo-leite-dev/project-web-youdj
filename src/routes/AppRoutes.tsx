import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireDjAuth } from '../features/auth/RequireDjAuth'
import { DjLayout } from '../layouts/DjLayout'
import { PublicLayout } from '../layouts/PublicLayout'
import { NotFoundPage } from '../pages/NotFoundPage'
import { DjLoginPage } from '../pages/dj/DjLoginPage'
import { DjPasswordResetPage } from '../pages/dj/DjPasswordResetPage'
import { DjPasswordResetRequestPage } from '../pages/dj/DjPasswordResetRequestPage'
import { DjRoomManagementPage } from '../pages/dj/DjRoomManagementPage'
import { DjRoomsPage } from '../pages/dj/DjRoomsPage'
import { DjSignUpPage } from '../pages/dj/DjSignUpPage'
import { GuestRoomPage } from '../pages/guest/GuestRoomPage'
import { HomePage } from '../pages/HomePage'
import { PrivacyPage } from '../pages/PrivacyPage'
import { TermsPage } from '../pages/TermsPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="dj" element={<DjLoginPage />} />
        <Route path="dj/esqueci-senha" element={<DjPasswordResetRequestPage />} />
        <Route path="dj/redefinir-senha" element={<DjPasswordResetPage />} />
        <Route path="dj/cadastro" element={<DjSignUpPage />} />
        <Route path="sala/:roomCode" element={<GuestRoomPage />} />
        <Route path="termos-de-uso" element={<TermsPage />} />
        <Route path="privacidade" element={<PrivacyPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route element={<RequireDjAuth />}>
        <Route path="dj/painel" element={<DjLayout />}>
          <Route index element={<Navigate to="/dj/painel/salas" replace />} />
          <Route path="salas" element={<DjRoomsPage />} />
          <Route path="salas/:roomId" element={<DjRoomManagementPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
