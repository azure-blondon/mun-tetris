// Utils
const utf8Decoder = new TextDecoder("utf-8");

function readCString(memory, address) {
    const bytes = new Uint8Array(memory.buffer);

    if (address < 0 || address >= bytes.length) {
        throw new RangeError("Invalid string pointer");
    }

    const end = bytes.indexOf(0, address);

    if (end === -1) {
        throw new Error("Unterminated string");
    }

    return utf8Decoder.decode(bytes.subarray(address, end));
}



const windows = new Map();
const memories = new Map();
let nextWindow = 1;

// Keyboard state
const keysDown = new Set();

let pendingKeyPresses = new Set();
let pendingKeyReleases = new Set();

let tickKeyPresses = new Set();
let tickKeyReleases = new Set();

const KEY_UP = 0;
const KEY_DOWN = 1;
const KEY_LEFT = 2;
const KEY_RIGHT = 3;
const KEY_Q = 4;

const keyMap = {
    ArrowUp: KEY_UP,
    ArrowDown: KEY_DOWN,
    ArrowLeft: KEY_LEFT,
    ArrowRight: KEY_RIGHT,
    KeyQ: KEY_Q,
};





// Keyboard events
window.addEventListener("keydown", event => {
    const key = keyMap[event.code];

    if (key === undefined) return;

    event.preventDefault();

    if (!keysDown.has(key)) {
        keysDown.add(key);
        pendingKeyPresses.add(key);
    }
});

window.addEventListener("keyup", event => {
    const key = keyMap[event.code];

    if (key === undefined) return;

    event.preventDefault();

    if (keysDown.has(key)) {
        keysDown.delete(key);
        pendingKeyReleases.add(key);
    }
});

window.addEventListener("blur", () => {
    for (const key of keysDown) {
        pendingKeyReleases.add(key);
    }

    keysDown.clear();
});


function inputBeginTick() {
    tickKeyPresses = pendingKeyPresses;
    tickKeyReleases = pendingKeyReleases;

    pendingKeyPresses = new Set();
    pendingKeyReleases = new Set();
}

const startTime = performance.now();




const gameHost = {
    // Window management

    create_window(width, height) {
        const canvas = document.createElement("canvas");

        canvas.width = width;
        canvas.height = height;

        canvas.style.imageRendering = "pixelated";
        canvas.style.width = `${width * 2}px`;
        canvas.style.height = `${height * 2}px`;

        document.body.appendChild(canvas);

        const handle = nextWindow++;

        windows.set(handle, {
            canvas,
            context: canvas.getContext("2d"),
        });

        return handle;
    },

    clear_window(handle, r, g, b) {
        const window = windows.get(handle);
        if (!window) return;

        const { context, canvas } = window;

        context.fillStyle = `rgb(${r}, ${g}, ${b})`;
        context.fillRect(0, 0, canvas.width, canvas.height);
    },

    fill_rectangle(handle, x, y, width, height, r, g, b) {
        const window = windows.get(handle);
        if (!window) return;

        const { context } = window;

        context.fillStyle = `rgb(${r}, ${g}, ${b})`;
        context.fillRect(x, y, width, height);
    },

    fill_text(handle, ptr_to_text, x, y, size, r, g, b) {
        const window = windows.get(handle);
        if (!window) return;

        const text = readCString(memories.get(0), ptr_to_text);

        const { context } = window;

        context.font = `${size}px sans-serif`;
        context.fillStyle = `rgb(${r}, ${g}, ${b})`;
        context.fillText(text, x, y);
    },

    present_window(handle) {
        // TODO: make every draw a command that gets processed here
    },

    close_window(handle) {
        const window = windows.get(handle);
        if (!window) return;

        window.canvas.remove();
        windows.delete(handle);
    },

    // Keyboard input

    is_key_down(key) {
        return keysDown.has(key) ? 1 : 0;
    },

    was_key_pressed(key) {
        return tickKeyPresses.has(key) ? 1 : 0;
    },

    was_key_released(key) {
        return tickKeyReleases.has(key) ? 1 : 0;
    },

    // Time

    elapsed_time() {
        return (performance.now() - startTime) / 1000;
    },

    // Random numbers

    random_integer(min, max) {
        if (min > max) {
            throw new RangeError(
                "random_integer: min must be <= max"
            );
        }

        return Math.floor(
            Math.random() * (max - min + 1)
        ) + min;
    },
};






// Start the game
async function main() {
    const response = await fetch("./build/out.wasm");

    if (!response.ok) {
        throw new Error(`Could not load build/out.wasm: ${response.status}`);
    }

    const { instance } = await WebAssembly.instantiateStreaming(response, { game_host: gameHost });

    const game = instance.exports;
    const memory = game.memory;

    if (!memory) {
    throw new Error("WASM module must export a memory named \"memory\"");
    }

    memories.set(0, memory);

    if (!game.game_init || !game.game_update || !game.game_draw) {
        throw new Error("WASM module must export game_init, game_update and game_draw");
    }

    game.game_init();

    let previousTime = 0;
    let accumulator = 0;

    const tickDuration = 0.3;

    function frame(timestamp) {
        if (previousTime === 0) {
            previousTime = timestamp;
        }

        const delta = Math.min((timestamp - previousTime) / 1000, 0.1);

        previousTime = timestamp;
        accumulator += delta;

        while (accumulator >= tickDuration) {
            inputBeginTick();

            game.game_update();

            accumulator -= tickDuration;
        }

        game.game_draw();

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}





main().catch(error => {
    console.error(error);

    document.body.insertAdjacentHTML(
        "beforeend",
        `<p style="color: red">Error: ${error.message}</p>`
    );
});



