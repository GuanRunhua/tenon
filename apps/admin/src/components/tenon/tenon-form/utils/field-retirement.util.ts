// Tells a member when native field state should retire its temporary work: an external value
// replacement or touched true→false. Its own writes and unrelated form updates pass through.
export function createFieldRetirement() {
  let isObserved = false;
  let previous: unknown;
  let wasTouched = false;
  let hasOwn = false;
  let own: unknown;
  return {
    // Records a value this member is about to write, so its echo does not retire work.
    markOwn(this: void, value: unknown) {
      own = value;
      hasOwn = true;
    },
    clearOwn(this: void) {
      hasOwn = false;
      own = undefined;
    },
    // shortcut: manually clearing touched also retires work; use a native reset event if one is added.
    observe(this: void, value: unknown, touched: boolean) {
      if (!isObserved) {
        isObserved = true;
        previous = value;
        wasTouched = touched;
        return false;
      }
      const isChanged = !Object.is(value, previous);
      const mustRetire =
        (wasTouched && !touched) || (isChanged && !(hasOwn && Object.is(value, own)));
      if (isChanged) {
        hasOwn = false;
        own = undefined;
      }
      previous = value;
      wasTouched = touched;
      return mustRetire;
    },
  };
}
