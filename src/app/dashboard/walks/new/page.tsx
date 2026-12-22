import { redirect } from 'next/navigation';
import { UI_ROUTES } from '@/lib/uiRoutes';

export default function LegacyWalkPage() {
  redirect(UI_ROUTES.walks);
}
