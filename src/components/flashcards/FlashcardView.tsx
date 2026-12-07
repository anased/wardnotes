// src/components/flashcards/FlashcardView.tsx
import React from 'react';
import Button from '@/components/ui/Button';
import type { Flashcard, ReviewQuality } from '@/types/flashcard';

// About two lines of text-lg on a ~390px phone. Longer text is left-aligned
// below lg, since centered multi-line paragraphs are hard to read.
const SHORT_TEXT_MAX_CHARS = 80;

/** Below lg: center short text, left-align longer text. Desktop stays centered. */
function mobileAlignClass(text: string | null | undefined): string {
  const plain = (text ?? '').replace(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g, '$1').trim();
  return plain.length > SHORT_TEXT_MAX_CHARS ? 'max-lg:text-left' : '';
}

interface FlashcardViewProps {
  flashcard: Flashcard;
  showAnswer: boolean;
  onShowAnswer: () => void;
  onSubmitReview: (quality: ReviewQuality) => void;
  isLoading?: boolean;
  clozeNumber?: number; // Add this prop to specify which cloze to hide
}

export function FlashcardView({ 
  flashcard, 
  showAnswer, 
  onShowAnswer, 
  onSubmitReview, 
  isLoading = false,
  clozeNumber = 1 // Default to first cloze
}: FlashcardViewProps) {
  
  const renderClozeCard = () => {
    if (!flashcard.cloze_content) return null;
    
    if (showAnswer) {
      // Show with all answers filled in
      const withAnswers = flashcard.cloze_content.replace(
        /\{\{c(\d+)::(.*?)(?:::.*?)?\}\}/g, 
        '<span class="bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 px-1 rounded font-semibold">$2</span>'
      );
      
      return (
        <div 
          className="text-lg leading-relaxed max-lg:text-left"
          dangerouslySetInnerHTML={{ __html: withAnswers }} 
        />
      );
    } else {
      // Show with only the specific cloze number hidden
      let processedContent = flashcard.cloze_content;
      
      // First, fill in all OTHER cloze deletions (not the current one being tested)
      processedContent = processedContent.replace(
        /\{\{c(\d+)::(.*?)(?:::.*?)?\}\}/g, 
        (match, clozeNum, content) => {
          if (parseInt(clozeNum) === clozeNumber) {
            // This is the cloze being tested - keep it as placeholder for now
            return match;
          } else {
            // This is a different cloze - show the answer
            return `<span class="text-blue-600 dark:text-blue-400 font-medium">${content}</span>`;
          }
        }
      );
      
      // Now replace the specific cloze being tested with a blank
      processedContent = processedContent.replace(
        new RegExp(`\\{\\{c${clozeNumber}::(.*?)(?:::.*?)?\\}\\}`, 'g'),
        '<span class="bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400 px-2 py-1 rounded font-mono">[...]</span>'
      );
      
      return (
        <div 
          className={`text-lg leading-relaxed ${mobileAlignClass(flashcard.cloze_content)}`}
          dangerouslySetInnerHTML={{ __html: processedContent }} 
        />
      );
    }
  };

  const renderFrontBackCard = () => {
    return (
      <div className="text-lg leading-relaxed">
        {showAnswer ? (
          <div>
            <div className={`mb-4 p-4 bg-gray-50 dark:bg-gray-800 rounded ${mobileAlignClass(flashcard.front_content)}`}>
              <div className="text-sm text-gray-600 dark:text-gray-400 mb-2">Question:</div>
              {flashcard.front_content}
            </div>
            <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded max-lg:text-left">
              <div className="text-sm text-blue-600 dark:text-blue-400 mb-2">Answer:</div>
              {flashcard.back_content}
            </div>
          </div>
        ) : (
          <div className={mobileAlignClass(flashcard.front_content)}>
            {flashcard.front_content}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="card w-full max-w-2xl mx-auto">
      <div className="p-6 min-h-[300px] flex flex-col">
        {/* Card Content */}
        <div className="flex-1 flex items-center justify-center mb-6">
          <div className="w-full text-center">
            {flashcard.card_type === 'cloze' ? renderClozeCard() : renderFrontBackCard()}
          </div>
        </div>

        {/* Card Info */}
        <div className="text-xs text-gray-500 dark:text-gray-400 mb-4 text-center">
          {flashcard.card_type === 'cloze' && (
            <div className="mb-2">
              Testing cloze #{clozeNumber}
            </div>
          )}
          <div className="flex justify-center space-x-4">
            <span>Reviews: {flashcard.total_reviews}</span>
            <span>Accuracy: {flashcard.total_reviews > 0 ? Math.round((flashcard.correct_reviews / flashcard.total_reviews) * 100) : 0}%</span>
            <span>Ease: {flashcard.ease_factor.toFixed(1)}</span>
          </div>
        </div>

        {/* Action Buttons: below lg a bar fixed to the bottom of the screen
            (the tab bar is hidden during a session), inline in the card on desktop. */}
        <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:border-t max-lg:border-gray-200 max-lg:bg-white max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:shadow-[0_-4px_12px_rgba(0,0,0,0.06)] max-lg:dark:border-gray-700 max-lg:dark:bg-gray-800">
        <div className="flex flex-col items-center space-y-4 max-lg:mx-auto max-lg:max-w-2xl">
          {!showAnswer ? (
            <Button
              onClick={onShowAnswer}
              disabled={isLoading}
              className="w-full max-w-xs max-lg:max-w-none max-lg:min-h-[44px]"
            >
              Show Answer
            </Button>
          ) : (
            <div className="w-full space-y-3 max-lg:space-y-2">
              <div className="text-sm text-gray-600 dark:text-gray-400 text-center mb-3 max-lg:mb-0 max-lg:text-xs">
                How well did you know this?
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 max-lg:grid-cols-4 [&>button]:max-lg:min-h-[44px] [&>button]:max-lg:px-2">
                <Button
                  onClick={() => onSubmitReview(0)}
                  disabled={isLoading}
                  variant="outline"
                  className="text-red-600 hover:bg-red-50 border-red-200 hover:border-red-300"
                >
                  Again
                </Button>
                <Button
                  onClick={() => onSubmitReview(1)}
                  disabled={isLoading}
                  variant="outline"
                  className="text-orange-600 hover:bg-orange-50 border-orange-200 hover:border-orange-300"
                >
                  Hard
                </Button>
                <Button
                  onClick={() => onSubmitReview(3)}
                  disabled={isLoading}
                  variant="outline"
                  className="text-green-600 hover:bg-green-50 border-green-200 hover:border-green-300"
                >
                  Good
                </Button>
                {/* ! beats the outline variant's gray text/border/hover, which Tailwind
                    emits after the blue utilities. Dark mode stays gray like the others. */}
                <Button
                  onClick={() => onSubmitReview(4)}
                  disabled={isLoading}
                  variant="outline"
                  className="!text-blue-600 hover:!bg-blue-50 !border-blue-200 hover:!border-blue-300 dark:!text-gray-300 dark:!border-gray-600 dark:hover:!bg-gray-700 dark:hover:!border-gray-600"
                >
                  Easy
                </Button>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* Keyboard Shortcuts Help: below lg, only show it with a mouse/trackpad,
            since touch devices have no keyboard shortcuts. */}
        {!showAnswer ? (
          <div className="text-xs text-gray-400 text-center mt-4 max-lg:hidden max-lg:[@media(hover:hover)_and_(pointer:fine)]:block">
            Press Space or Enter to show answer
          </div>
        ) : (
          <div className="text-xs text-gray-400 text-center mt-4 max-lg:hidden max-lg:[@media(hover:hover)_and_(pointer:fine)]:block">
            Press 1-4 for rating or use buttons above
          </div>
        )}
      </div>
    </div>
  );
}