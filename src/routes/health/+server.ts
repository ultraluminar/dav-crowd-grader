import { json } from '@sveltejs/kit';
import { getRepository } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	try {
		const repo = getRepository();
		if (!repo.ping()) {
			return json({ status: 'error' }, { status: 503 });
		}
		const activeCycle = repo.getActiveCycle();
		const memberSync = repo.getMemberSyncInfo();
		return json({
			status: 'ok',
			activeCycleId: activeCycle.id,
			membersSynced: memberSync.count
		});
	} catch {
		return json({ status: 'error' }, { status: 503 });
	}
};
