  openDefs() {
    const svg = (id, name, icon) => ({ id: id, name: name, icon: icon });
    const pair = (id, name, back, fwd) => ({ id: id, name: name, back: back, fwd: fwd });
    return {
      failed: [
        svg('a', 'A warning, the dot its point', '#f-a'), svg('1', 'A big dot, the cross inside', '#f-1'), svg('2', 'A big dot, the ! inside', '#f-2'),
        svg('3', 'The dot broken in two', '#f-3'), svg('4', 'The dot struck through', '#f-4'), svg('5', 'An empty dot, a cross left', '#f-5')
      ],
      awaiting: [
        svg('a', 'The dot at the bottom', '#w-a'), svg('1', 'The dot at the top', '#w-1'), svg('2', 'The dot in the middle', '#w-2'),
        svg('3', 'The dot asleep', '#w-3'), svg('4', 'The dot, and time passing', '#w-4')
      ],
      turn: [
        pair('a', 'As now', '#i-back', '#i-fwd'), pair('1', 'A quarter turn', '#bk-1', '#fw-1'), pair('2', 'A hook', '#bk-2', '#fw-2'),
        pair('3', 'Over the top', '#bk-3', '#fw-3'), pair('4', 'Round the ring', '#bk-4', '#fw-4')
      ],
      make: [
        svg('1', 'A big dot, the plus inside', '#c-1'), svg('2', 'A dot, and a plus beside it', '#c-2'),
        svg('3', 'A dot still to be made', '#c-3'), svg('4', 'The dot sent off', '#c-4')
      ]
    };
  }
