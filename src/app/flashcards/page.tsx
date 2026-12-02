'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import useAuth from '@/lib/hooks/useAuth';
import { FlashcardDashboard } from '@/components/flashcards/FlashcardDashboard';
import PageContainer from '@/components/layout/PageContainer';
import Spinner from '@/components/ui/Spinner';

function FlashcardsPageContent() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  // "New content" > Flashcard lands here with ?new=1 (and ?topic= from a topic page)
  const searchParams = useSearchParams();
  const newRequested = searchParams?.get('new') === '1';
  const requestedTopic = searchParams?.get('topic') || null;
  const [createRequest, setCreateRequest] = useState<{ topicId: string | null } | null>(null);

  useEffect(() => {
    if (!newRequested) return;
    setCreateRequest({ topicId: requestedTopic });
    router.replace('/flashcards', { scroll: false });
  }, [newRequested, requestedTopic]);

  useEffect(() => {
    // If not logged in, redirect to login page
    if (!authLoading && !user) {
      router.push('/auth');
    }
  }, [user, authLoading, router]);

  if (authLoading) {
    return (
      <PageContainer title="Flashcards">
        <div className="flex items-center justify-center h-64">
          <Spinner size="md" color="primary" />
        </div>
      </PageContainer>
    );
  }

  if (!user) {
    return null; // Will redirect to auth
  }

  return (
    <PageContainer title="Flashcards">
      <FlashcardDashboard createRequest={createRequest} onCreateRequestHandled={() => setCreateRequest(null)} />
    </PageContainer>
  );
}

// useSearchParams needs a Suspense boundary so the page can still be prerendered.
export default function FlashcardsPage() {
  return (
    <Suspense fallback={null}>
      <FlashcardsPageContent />
    </Suspense>
  );
}
