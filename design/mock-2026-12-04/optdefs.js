  openDefs() {
    const svg = (id, name, icon) => ({ id: id, name: name, icon: icon });
    return {
      failed: [
        svg('a', 'A warning, the dot its point', '#f-a'), svg('1', 'A big dot, the ! inside', '#f-2'), svg('2', 'The dot gone triangular, the ! inside', '#f-6'),
        svg('3', 'The dot gone diamond, the ! inside', '#f-7'), svg('4', 'A big !, the dot its point', '#f-b'), svg('5', 'The dot, a ! beside it', '#f-8'),
        svg('6', 'An empty dot, the ! inside', '#f-9')
      ]
    };
  }

  dashDefs() {
    return {
      ways: [
        { id: '1', name: 'Clockwise' }, { id: '2', name: 'Counter-clockwise' }, { id: '3', name: 'Criss-cross' },
        { id: '4', name: 'As you read: across, then down' }, { id: '5', name: 'In place: the one box breathes' }
      ],
      paces: [{ id: '1', name: 'A box a second' }, { id: '2', name: 'A box every 2 seconds' }, { id: '3', name: 'A box every 3 seconds' }]
    };
  }
