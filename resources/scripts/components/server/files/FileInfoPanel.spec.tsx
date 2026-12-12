/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import FileInfoPanel from './FileInfoPanel';

afterEach(cleanup);

it('shows the file info and downloads instead of opening the editor', () => {
    const onDownload = vi.fn();
    const onBack = vi.fn();

    render(
        <FileInfoPanel
            name='paper.jar'
            path='/paper.jar'
            message='This is a binary file, so it cannot be edited as text.'
            size={48 * 1024 * 1024}
            mimetype='application/java-archive'
            onDownload={onDownload}
            onBack={onBack}
        />
    );

    expect(screen.getByText('paper.jar')).toBeVisible();
    expect(screen.getByText(/binary file/)).toBeVisible();
    expect(screen.getByText('48 MiB')).toBeVisible();
    expect(screen.getByText('application/java-archive')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Download/ }));
    expect(onDownload).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    expect(onBack).toHaveBeenCalledOnce();
});
