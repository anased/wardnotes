// src/components/notes/NoteViewer.tsx - Updated
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Note } from '@/lib/supabase/client';
import useNotes from '@/lib/hooks/useNotes';
import { useSubscription } from '@/lib/hooks/useSubscription'; // Add this import

import Button from '../ui/Button';
import CategoryBadge from '../ui/CategoryBadge';
import useTopics from '@/lib/hooks/useTopics';
import { noteSpecialty } from '@/lib/utils/specialty';
import NoteFieldBadges from './NoteFieldBadges';
import NoteEditor, { SelectionInfo } from './NoteEditor';
import { EnhancedFlashcardGeneratorModal } from './EnhancedFlashcardGeneratorModal';
import PremiumFeatureGate from '../premium/PremiumFeatureGate'; // Import the premium gate
import { FlashcardIntegrationButton } from './FlashcardIntegrationButton';
import NoteFlashcardsSection from './NoteFlashcardsSection';
import SelectionFloatingButton from './SelectionFloatingButton';
import RelatedNotes from './RelatedNotes';
import NoteActionsMenu from './NoteActionsMenu';
import { useQuota } from '@/lib/hooks/useQuota';
import NoteTopicChips from '../topics/NoteTopicChips';
import LinksSection from '../links/LinksSection';
import { CreateFlashcardModal } from '../flashcards/CreateFlashCardModal';
import { FlashcardService } from '@/services/flashcard';
import type { FlashcardDeck } from '@/types/flashcard';

interface NoteViewerProps {
  note: Note;
}

export default function NoteViewer({ note }: NoteViewerProps) {
  const router = useRouter();
  const { isPremium } = useSubscription();
  const { removeNote } = useNotes();
  const { graph: topicGraph } = useTopics();
  const specialty = noteSpecialty(topicGraph, note);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showFlashcardModal, setShowFlashcardModal] = useState(false);
  // "Generate Flashcards" opened from the small-screen ⋯ menu
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const { refreshQuota } = useQuota();

  // Manual flashcard creation state
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [showFloatingButton, setShowFloatingButton] = useState(false);
  const [showManualFlashcardModal, setShowManualFlashcardModal] = useState(false);
  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeck[]>([]);
  const [deckRefreshTrigger, setDeckRefreshTrigger] = useState(0);

  // Format the date (e.g., "May 2, 2025")
  const formattedDate = new Date(note.created_at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // Load flashcard decks for manual creation
  useEffect(() => {
    const loadDecks = async () => {
      try {
        const decks = await FlashcardService.getDecks();
        setFlashcardDecks(decks);
      } catch (error) {
        console.error('Failed to load flashcard decks:', error);
      }
    };

    loadDecks();
  }, [deckRefreshTrigger]);

  // Handle selection changes from editor
  const handleSelectionChange = (selectionInfo: SelectionInfo | null) => {
    setSelection(selectionInfo);
    setShowFloatingButton(!!selectionInfo);
  };

  // Open manual flashcard creation modal
  const handleCreateFlashcard = () => {
    setShowManualFlashcardModal(true);
    setShowFloatingButton(false);
  };

  // Close manual flashcard modal
  const handleManualModalClose = () => {
    setShowManualFlashcardModal(false);
    setSelection(null);
  };

  // Handle flashcard created successfully
  const handleFlashcardCreated = () => {
    // Trigger refresh of flashcard list and decks
    setDeckRefreshTrigger(prev => prev + 1);
    handleManualModalClose();
  };

  const handleEdit = () => {
    router.push(`/notes/${note.id}/edit`); // Add this function
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      await removeNote(note.id);
      router.push('/notes');
    } catch (err) {
      console.error('Error deleting note:', err);
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col space-y-4 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
        <div>
          <h1 className="text-2xl font-bold">{note.title}</h1>
          <div className="flex items-center mt-2 space-x-3">
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {formattedDate}
            </span>
            {specialty && (
              <Link
                href={`/topics/${specialty.topicId}`}
                aria-label={`Open topic ${specialty.name}`}
                className="rounded-full transition hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                <CategoryBadge category={specialty.name} />
              </Link>
            )}
            <NoteFieldBadges note={note} />
          </div>
          <NoteTopicChips noteId={note.id} />
        </div>
        
        {/* Small screens: Edit stays visible; everything else is in the ⋯ menu */}
        <div className="flex items-center gap-2 md:hidden">
          <Button variant="outline" onClick={handleEdit} className="inline-flex items-center h-10">
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Edit
          </Button>
          <NoteActionsMenu
            noteTitle={note.title}
            onGenerateFlashcards={() => setShowGenerateModal(true)}
            onAnkiExport={() => setShowFlashcardModal(true)}
            onDelete={() => setShowDeleteConfirm(true)}
          />
        </div>

        <div className="hidden md:flex space-x-3">
          {/* Enhanced Flashcard Integration Button */}
          <FlashcardIntegrationButton 
            noteId={note.id}
            noteTitle={note.title}
            isPremium={isPremium} // Use isPremium from subscription hook
          />

          {/* Original Flashcard Generator (for backward compatibility) */}
          <PremiumFeatureGate
            featureName="AI Flashcard Generator (Legacy)"
            description="Generate Anki-compatible flashcards from this note (legacy export)."
          >
            <Button 
              variant="outline"
              onClick={() => setShowFlashcardModal(true)}
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Anki Export
            </Button>
          </PremiumFeatureGate>
          <Button variant="outline" onClick={handleEdit}>
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            Edit
          </Button>
          
          <Button 
            variant="outline" 
            onClick={() => setShowDeleteConfirm(true)}
            className="text-red-600 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-600 dark:hover:bg-red-900/20"
          >
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Delete
          </Button>
        </div>
      </div>
      
      {/* Labels (tags) */}
      {note.tags && note.tags.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-4">
          {note.tags.map((tag) => (
            <Link
              key={tag}
              href={`/notes?tag=${encodeURIComponent(tag)}`}
              aria-label={`Show notes labeled ${tag}`}
              className="tag hover:bg-gray-200 dark:hover:bg-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              {tag}
            </Link>
          ))}
        </div>
      )}
      
      {/* Note content */}
      <div className="p-4 bg-white rounded-lg shadow dark:bg-gray-800">
        <NoteEditor
          content={note.content}
          onChange={() => {}}
          editable={false}
          onSelectionChange={handleSelectionChange}
        />
      </div>

      {/* Flashcards Section */}
      <NoteFlashcardsSection
        noteId={note.id}
        noteTitle={note.title}
      />

      {/* Labeled links to and from other notes and trials */}
      <LinksSection self={{ type: 'note', id: note.id }} selfLabel="This note" />

      {/* Related notes (shared topics / labels) */}
      <RelatedNotes note={note} />

      {/* Floating button for manual flashcard creation */}
      {showFloatingButton && selection && (
        <SelectionFloatingButton
          coordinates={selection.coordinates}
          onClick={handleCreateFlashcard}
          onDismiss={() => setShowFloatingButton(false)}
        />
      )}

      {/* Manual flashcard creation modal */}
      {showManualFlashcardModal && (
        <CreateFlashcardModal
          isOpen={showManualFlashcardModal}
          onClose={handleManualModalClose}
          decks={flashcardDecks}
          noteId={note.id}
          noteTags={note.tags || []}
          initialTopicIds={(note.note_topics ?? []).map((t) => t.topic_id)}
          referenceText={selection?.text}
          onFlashcardCreated={handleFlashcardCreated}
        />
      )}

      {/* Delete confirmation modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black bg-opacity-50">
          <div className="w-full max-w-md p-6 bg-white rounded-lg shadow-lg dark:bg-gray-800">
            <h3 className="mb-4 text-lg font-medium">Delete Note</h3>
            <p className="mb-4 text-gray-600 dark:text-gray-300">
              Are you sure you want to delete this note? This action cannot be undone.
            </p>
            <div className="flex justify-end space-x-3">
              <Button
                variant="outline"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleDelete}
                isLoading={isDeleting}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
      
      {/* Generate Flashcards from the small-screen menu */}
      {showGenerateModal && (
        <EnhancedFlashcardGeneratorModal
          isOpen={showGenerateModal}
          onClose={() => setShowGenerateModal(false)}
          noteId={note.id}
          noteTitle={note.title}
          onSuccess={refreshQuota}
        />
      )}

      {/* Flashcard Generator Modal - only shown for premium users */}
      {showFlashcardModal && (
        <EnhancedFlashcardGeneratorModal
          isOpen={showFlashcardModal}
          onClose={() => setShowFlashcardModal(false)}
          noteId={note.id}
          noteTitle={note.title}
        />
      )}
    </div>
  );
}