use std::net::SocketAddr;

use sf_mock_server::{build_router, MockServerState};
use tokio::net::TcpListener;

#[tokio::main]
async fn main() {
    let mut port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(4177);

    let args: Vec<String> = std::env::args().collect();
    if let Some(pos) = args.iter().position(|a| a == "--port") {
        if let Some(val) = args.get(pos + 1).and_then(|s| s.parse().ok()) {
            port = val;
        }
    }

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let app = build_router(MockServerState::default());
    let listener = TcpListener::bind(addr).await.expect("bind mock server");
    println!("sf-mock-server listening on http://{}", addr);
    axum::serve(listener, app).await.expect("serve mock server");
}
