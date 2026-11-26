import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { TimetableApp } from './timetable-app';
import { parseInitialView } from '@/lib/auth/access-policy';

interface HomePageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const session = await auth();

  // The middleware answers first; this is an unreachable-in-practice fallback.
  if (!session?.user) {
    redirect('/admin/login');
  }

  const params = await searchParams;
  const view = Array.isArray(params.view) ? params.view[0] : params.view;

  return (
    <TimetableApp
      initialView={parseInitialView(view)}
      user={{
        id: session.user.id,
        name: session.user.name ?? '',
        email: session.user.email ?? '',
        role: session.user.role,
        centreId: session.user.centreId,
        teacherId: session.user.teacherId,
      }}
    />
  );
}
