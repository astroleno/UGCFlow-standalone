const taskDAO = require('../server/db/taskDAO');
const { v4: uuidv4 } = require('uuid');

async function test() {
    console.log('Testing TaskDAO.findStalled...');

    // 1. Check if method exists
    if (typeof taskDAO.findStalled !== 'function') {
        console.error('FAIL: taskDAO.findStalled is NOT a function!');
        process.exit(1);
    }
    console.log('PASS: taskDAO.findStalled exists.');

    // 1.5 Create a dummy project
    const projectDAO = require('../server/db/projectDAO');
    try {
        projectDAO.create({ id: 'test-proj', name: 'Test Project' });
    } catch (e) {
        // Ignore if exists
    }

    // 2. Create a dummy task
    const taskId = uuidv4();
    const task = taskDAO.create({
        id: taskId,
        project_id: 'test-proj',
        type: 'test',
        status: 'running',
        params: {},
    });
    console.log('Created task:', task.id);

    // 3. Manually update it to be old
    const oldTime = Date.now() - 1000 * 60 * 60; // 1 hour ago
    taskDAO.update(taskId, { updated_at: oldTime });
    // Wait, update sets updated_at to now(). We need raw SQL to fake it.
    const db = require('../server/db/index').getDB();
    db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(oldTime, taskId);
    console.log('Faked task time to 1 hour ago.');

    // 4. Call findStalled
    const stalled = taskDAO.findStalled(1000 * 60 * 10); // 10 mins timeout
    console.log('Found stalled tasks:', stalled.length);

    const found = stalled.find(t => t.id === taskId);
    if (found) {
        console.log('PASS: Successfully found stalled task.');
    } else {
        console.error('FAIL: Did not find the stalled task.');
        process.exit(1);
    }

    // Cleanup
    db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
    console.log('Cleanup done.');
}

test().catch(e => {
    console.error('Test failed:', e);
    process.exit(1);
});
