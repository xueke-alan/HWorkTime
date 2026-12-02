/* AGPL-3.0-or-later. The build inserts Mortal's action-to-event mapping. */
#![allow(dead_code,unexpected_cfgs)]
mod algo; mod arena; mod array; mod chi_type; mod consts; mod hand; mod macros;
mod mjai; mod rankings; mod state; mod tile; mod vec_ops;
use anyhow::{Context, Result, ensure};
use arena::board::{Board, BoardState, Poll};
use mjai::{Event, EventExt};
use serde_json::{json,Value};
use state::PlayerState;
use std::cell::RefCell;

#[derive(Default)]
struct Table {
    board: BoardState,
    output: Vec<u8>,
    obs: Vec<f32>,
    mask: Vec<u8>,
    log_pos: usize,
}
thread_local! { static TABLE: RefCell<Table> = RefCell::new(Table::default()); }

fn reaction(state: &PlayerState, action: usize, kan_select_idx: Option<usize>) -> Result<Event> {
    let actor = state.player_id();
    let cans = state.last_cans();
    let akas_in_hand = state.akas_in_hand();
    /* UPSTREAM_ACTIONS */
    Ok(event)
}

impl Table {
    fn step(&mut self, codes: [i32;4]) -> Result<Value> {
        let mut reactions: [EventExt;4] = Default::default();
        for (seat, code) in codes.into_iter().enumerate() {
            if code < 0 { continue }
            let state = &self.board.agent_context().player_states[seat];
            let event = reaction(state, (code % 64) as usize, (code >= 64).then(|| (code / 64 - 1) as usize))?;
            state.validate_reaction(&event)?;
            reactions[seat] = EventExt::no_meta(event);
        }
        let ended = matches!(self.board.poll(reactions)?, Poll::End);
        let ctx = self.board.agent_context();
        let events = &ctx.log[self.log_pos..];
        self.log_pos = ctx.log.len();
        let mut options = vec![vec![];4];
        let mut guards = [true;4];
        if !ended {
            for (seat, state) in ctx.player_states.iter().enumerate() {
                if !state.last_cans().can_act() {continue}
                let (_, mask) = state.encode_obs(3, false);
                guards[seat] = !mask[43] || state.rule_based_agari();
                for (action, &legal) in mask.iter().enumerate() {
                    if !legal {continue}
                    let kans = state.ankan_candidates().iter().chain(state.kakan_candidates());
                    if action == 42 && kans.clone().count() > 1 {
                        for tile in kans {
                            let idx = tile.as_u8() as usize;
                            options[seat].push(json!({"code":action+64*(idx+1),"event":reaction(state,action,Some(idx))?}));
                        }
                    } else {
                        options[seat].push(json!({"code":action,"event":reaction(state,action,None)?}));
                    }
                }
            }
        }
        let result = self.board.end();
        Ok(json!({"events":events,"options":options,"guards":guards,"end":ended,
                  "scores":result.scores,"renchan":result.can_renchan,"won":result.has_hora,
                  "abortive":result.has_abortive_ryukyoku,"sticks":result.kyotaku_left}))
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn start(seed:u32, salt:u32, kyoku:u8, honba:u8, sticks:u8, a:i32,b:i32,c:i32,d:i32) {
    TABLE.with_borrow_mut(|t| {
        let mut board = Board{kyoku,honba,kyotaku:sticks,scores:[a,b,c,d],..Default::default()};
        board.init_from_seed((seed.into(),salt.into()));
        t.board = board.into_state();
        t.log_pos = 0;
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn step(a:i32,b:i32,c:i32,d:i32) -> usize {
    TABLE.with_borrow_mut(|t| {
        let value = t.step([a,b,c,d]).unwrap_or_else(|e|json!({"error":e.to_string()}));
        t.output = serde_json::to_vec(&value).unwrap();
        t.output.as_ptr() as usize
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn output_len() -> usize { TABLE.with_borrow(|t|t.output.len()) }
#[unsafe(no_mangle)]
pub extern "C" fn features(seat:usize, kan:bool) -> usize {
    TABLE.with_borrow_mut(|t| {
        let (obs,mask) = t.board.agent_context().player_states[seat].encode_obs(3,kan);
        t.obs = obs.into_raw_vec_and_offset().0;
        t.mask = mask.iter().map(|&v| u8::from(v)).collect();
        t.obs.as_ptr() as usize
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn mask_ptr() -> usize { TABLE.with_borrow(|t|t.mask.as_ptr() as usize) }
