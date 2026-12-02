import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import NewContentMenu from './NewContentMenu';

describe('NewContentMenu', () => {
  it('opens a menu of content types, each linking to the page that creates it', async () => {
    const user = userEvent.setup();
    render(<NewContentMenu buttonClassName="">New content</NewContentMenu>);

    const button = screen.getByRole('button', { name: 'New content' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.getAttribute('href'))).toEqual([
      '/notes/new',
      '/reading?add=1',
      '/trials?new=1',
      '/flashcards?new=1',
    ]);
    expect(items[0]).toHaveFocus();
  });

  it('carries the topic and closes with Escape', async () => {
    const user = userEvent.setup();
    render(
      <NewContentMenu buttonClassName="" topicId="t1">
        New content
      </NewContentMenu>
    );
    await user.click(screen.getByRole('button', { name: 'New content' }));
    expect(screen.getByRole('menuitem', { name: /Flashcard/ })).toHaveAttribute('href', '/flashcards?new=1&topic=t1');

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /Article/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New content' })).toHaveFocus();
  });
});
