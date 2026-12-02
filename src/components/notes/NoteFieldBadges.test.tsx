import { render, screen } from '@testing-library/react';
import NoteFieldBadges from './NoteFieldBadges';

describe('NoteFieldBadges', () => {
  it('renders nothing for an answered note', () => {
    const { container } = render(<NoteFieldBadges note={{ status: 'answered' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows an Unanswered badge for open questions', () => {
    render(<NoteFieldBadges note={{ status: 'unanswered' }} />);
    expect(screen.getByText('Unanswered')).toBeInTheDocument();
  });

  it('copes with notes loaded before the field existed', () => {
    const legacy = {} as { status: 'answered' };
    const { container } = render(<NoteFieldBadges note={legacy} />);
    expect(container).toBeEmptyDOMElement();
  });
});
