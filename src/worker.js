
onmessage = async event => {
  try {
    const p = event.data;
    let result;
    if (p.action === 'manual') result = TestFlowOptimizer.manual(p.raw, p.targets, p.options, p.base);
    else if (p.action === 'stress') result = TestFlowOptimizer.stress(p.raw, p.row, p.percent, p.options, p.arrivalPolicy);
    else if (!p.action || p.action === 'search') result = await TestFlowOptimizer.searchAsync(p.raw, p.options, {
      progress: (done, total) => postMessage({type: 'progress', done, total})
    });
    else throw new Error('Unsupported comparison action');
    postMessage({type: 'result', result});
  } catch (error) {
    postMessage({type: 'error', message: error.message});
  }
};
