package MetaCPAN::Web::Controller::Requires;

use Moose;
use namespace::autoclean;

BEGIN { extends 'MetaCPAN::Web::Controller' }

# Column order defines the indices of the ?sort=[[col,dir]] parameter handled
# by the Sortable action role (lib/MetaCPAN/Web/ActionRole/Sortable.pm).
__PACKAGE__->config(
    sort => {
        distribution => {
            columns => [qw(name abstract date)],
            default => [qw(date desc)],
        },
        module => {
            columns => [qw(name abstract date)],
            default => [qw(date desc)],
        }
    }
);

sub distribution : Chained('/dist/root') PathPart('requires') Args(0)
    Does('Sortable') {
    my ( $self, $c, $sort ) = @_;
    my $dist = $c->stash->{distribution_name};

    my $page      = $c->req->page;
    my $page_size = $c->req->get_page_size(50);

    my $data
        = $c->model('API::Release')
        ->reverse_dependencies( $dist, $page, $page_size, $sort )
        ->get;

    my $pageset = $self->pageset( $page, $page_size, $data->{total} );

    $c->stash( {
        %{$data},
        type_of_required => 'dist',
        required         => $dist,
        pageset          => $pageset,
        template         => 'requires.tx',
    } );
}

sub module : Chained('/module/root') PathPart('requires') Args(0)
    Does('Sortable') {
    my ( $self, $c, $sort ) = @_;
    my $module = $c->stash->{module_name};

    my $page      = $c->req->page;
    my $page_size = $c->req->get_page_size(50);

    my $data
        = $c->model('API::Module')
        ->requires( $module, $page, $page_size, $sort )
        ->get;

    my $pageset = $self->pageset( $page, $page_size, $data->{total} );

    $c->stash( {
        %{$data},
        type_of_required => 'module',
        required         => $module,
        pageset          => $pageset,
        template         => 'requires.tx',
    } );
}

__PACKAGE__->meta->make_immutable;

1;
